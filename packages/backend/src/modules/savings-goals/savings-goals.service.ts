import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { eq, and, sql, desc } from 'drizzle-orm';
import { DATABASE_TOKEN, type DrizzleDB } from '../../database/database.module';
import { savingsGoals, savingsContributions } from './savings-goals.schema';
import { firstRow } from '../../common/db/first-row';

// Postgres returns numeric columns as strings, so amounts are converted where rows are read.
function withNumericAmounts<T extends { targetAmount: number; currentAmount: number }>(goal: T): T {
  return {
    ...goal,
    targetAmount: Number(goal.targetAmount),
    currentAmount: Number(goal.currentAmount),
  };
}

function withNumericAmount<T extends { amount: number }>(contribution: T): T {
  return { ...contribution, amount: Number(contribution.amount) };
}

function progressOf(goal: { targetAmount: number; currentAmount: number }) {
  return goal.targetAmount > 0 ? Math.min((goal.currentAmount / goal.targetAmount) * 100, 100) : 0;
}

@Injectable()
export class SavingsGoalsService {
  constructor(@Inject(DATABASE_TOKEN) private db: DrizzleDB) {}

  async findAll(userId: string) {
    const goals = await this.db
      .select()
      .from(savingsGoals)
      .where(eq(savingsGoals.userId, userId))
      .orderBy(desc(savingsGoals.createdAt));

    return goals.map((row) => {
      const goal = withNumericAmounts(row);
      return { ...goal, progress: progressOf(goal) };
    });
  }

  async findById(userId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(savingsGoals)
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)))
      .limit(1);

    if (!row) throw new NotFoundException('Savings goal not found');
    const goal = withNumericAmounts(row);

    const contributions = await this.db
      .select()
      .from(savingsContributions)
      .where(eq(savingsContributions.goalId, id))
      .orderBy(desc(savingsContributions.date));

    return {
      ...goal,
      progress: progressOf(goal),
      contributions: contributions.map(withNumericAmount),
    };
  }

  async create(
    userId: string,
    data: {
      name: string;
      targetAmount: number;
      deadline?: string;
      icon?: string;
      color?: string;
    },
  ) {
    const goal = firstRow(
      await this.db
        .insert(savingsGoals)
        .values({
          userId,
          name: data.name,
          targetAmount: data.targetAmount,
          deadline: data.deadline,
          icon: data.icon,
          color: data.color,
        })
        .returning(),
    );

    return withNumericAmounts(goal);
  }

  async update(
    userId: string,
    id: string,
    data: {
      name?: string;
      targetAmount?: number;
      deadline?: string;
      icon?: string;
      color?: string;
    },
  ) {
    await this.findById(userId, id);

    const [updated] = await this.db
      .update(savingsGoals)
      .set({
        ...data,
        updatedAt: new Date(),
      })
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)))
      .returning();

    return updated && withNumericAmounts(updated);
  }

  async remove(userId: string, id: string) {
    await this.findById(userId, id);
    await this.db
      .delete(savingsGoals)
      .where(and(eq(savingsGoals.id, id), eq(savingsGoals.userId, userId)));
  }

  async addContribution(
    userId: string,
    goalId: string,
    amount: number,
    note?: string,
    date?: string,
  ) {
    await this.findById(userId, goalId);

    const contributionDate = date || new Date().toISOString().slice(0, 10);

    const contribution = firstRow(
      await this.db
        .insert(savingsContributions)
        .values({
          goalId,
          amount,
          note,
          date: contributionDate,
        })
        .returning(),
    );

    // The arithmetic stays in the database: numeric is exact there, and two
    // contributions arriving together cannot overwrite each other.
    const newCurrentAmount = sql`${savingsGoals.currentAmount} + ${amount}`;
    const isCompleted = sql`${newCurrentAmount} >= ${savingsGoals.targetAmount}`;
    await this.db
      .update(savingsGoals)
      .set({
        currentAmount: newCurrentAmount,
        isCompleted,
        completedAt: sql`CASE WHEN ${isCompleted} THEN ${new Date().toISOString()} ELSE ${savingsGoals.completedAt} END`,
        updatedAt: new Date(),
      })
      .where(eq(savingsGoals.id, goalId));

    return withNumericAmount(contribution);
  }

  async removeContribution(userId: string, goalId: string, contributionId: string) {
    // Verify goal ownership
    await this.findById(userId, goalId);

    const [contribution] = await this.db
      .select()
      .from(savingsContributions)
      .where(
        and(eq(savingsContributions.id, contributionId), eq(savingsContributions.goalId, goalId)),
      )
      .limit(1);

    if (!contribution) throw new NotFoundException('Contribution not found');

    await this.db.delete(savingsContributions).where(eq(savingsContributions.id, contributionId));

    const newCurrentAmount = sql`GREATEST(0, ${savingsGoals.currentAmount} - ${contribution.amount})`;
    const isCompleted = sql`${newCurrentAmount} >= ${savingsGoals.targetAmount}`;
    await this.db
      .update(savingsGoals)
      .set({
        currentAmount: newCurrentAmount,
        isCompleted,
        completedAt: sql`CASE WHEN ${isCompleted} THEN ${savingsGoals.completedAt} ELSE NULL END`,
        updatedAt: new Date(),
      })
      .where(eq(savingsGoals.id, goalId));
  }

  async getSummary(userId: string) {
    const [row] = await this.db
      .select({
        totalSaved: sql<string>`COALESCE(SUM(${savingsGoals.currentAmount}), 0)`,
        totalTarget: sql<string>`COALESCE(SUM(${savingsGoals.targetAmount}), 0)`,
        activeGoals: sql<string>`COUNT(*) FILTER (WHERE NOT ${savingsGoals.isCompleted})`,
        completedGoals: sql<string>`COUNT(*) FILTER (WHERE ${savingsGoals.isCompleted})`,
      })
      .from(savingsGoals)
      .where(eq(savingsGoals.userId, userId));

    const totalSaved = Number(row?.totalSaved ?? 0);
    const totalTarget = Number(row?.totalTarget ?? 0);

    return {
      totalSaved,
      totalTarget,
      activeGoals: Number(row?.activeGoals ?? 0),
      completedGoals: Number(row?.completedGoals ?? 0),
      savingsRate: totalTarget > 0 ? (totalSaved / totalTarget) * 100 : 0,
    };
  }
}
