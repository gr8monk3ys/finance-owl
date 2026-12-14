import { NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { savingsContributions, savingsGoals } from './savings-goals.schema';
import { SavingsGoalsService } from './savings-goals.service';

describe('SavingsGoalsService against Postgres', () => {
  let t: TestDatabase;
  let service: SavingsGoalsService;
  let make: ReturnType<typeof fixtures>;

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new SavingsGoalsService(t.db);
  });
  afterAll(() => t.close());

  async function goalFor(
    userId: string,
    overrides: Partial<typeof savingsGoals.$inferInsert> = {},
  ) {
    const [row] = await t.db
      .insert(savingsGoals)
      .values({
        userId,
        name: 'Vacation Fund',
        targetAmount: 5000,
        currentAmount: 2500,
        ...overrides,
      })
      .returning();
    return row!;
  }

  const storedGoal = async (id: string) =>
    (await t.db.select().from(savingsGoals).where(eq(savingsGoals.id, id)))[0]!;

  describe('findAll', () => {
    it('returns the user’s goals, newest first, each with progress capped at 100', async () => {
      const user = await make.user();
      const other = await make.user();
      await goalFor(user.id, { name: 'quarter', currentAmount: 1000, targetAmount: 4000 });
      await goalFor(user.id, { name: 'over', currentAmount: 6000, targetAmount: 3000 });
      await goalFor(user.id, { name: 'empty', currentAmount: 0, targetAmount: 1000 });
      await goalFor(other.id, { name: 'not mine' });

      const goals = await service.findAll(user.id);

      expect(goals.map((g) => [g.name, g.progress])).toEqual([
        ['empty', 0],
        ['over', 100],
        ['quarter', 25],
      ]);
    });

    it('reports amounts as numbers and no progress for a zero target', async () => {
      const user = await make.user();
      await goalFor(user.id, { targetAmount: 0, currentAmount: 0 });

      const [goal] = await service.findAll(user.id);

      expect(goal).toMatchObject({ targetAmount: 0, currentAmount: 0, progress: 0 });
    });

    it('returns an empty list for a user without goals', async () => {
      const user = await make.user();
      expect(await service.findAll(user.id)).toEqual([]);
    });
  });

  describe('findById', () => {
    it('returns the goal with progress and its contributions, newest date first', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id);
      await service.addContribution(user.id, goal.id, 100, 'older', '2026-01-01');
      await service.addContribution(user.id, goal.id, 500, 'Monthly savings', '2026-02-01');

      const result = await service.findById(user.id, goal.id);

      expect(result).toMatchObject({ id: goal.id, currentAmount: 3100, progress: 62 });
      expect(result.contributions.map((c) => [c.note, c.amount])).toEqual([
        ['Monthly savings', 500],
        ['older', 100],
      ]);
    });

    it('throws NotFound for a missing goal or another user’s', async () => {
      const user = await make.user();
      const other = await make.user();
      const theirs = await goalFor(other.id);

      await expect(service.findById(user.id, 'non-existent')).rejects.toThrow(NotFoundException);
      await expect(service.findById(user.id, theirs.id)).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('stores a goal with every field and nothing saved yet', async () => {
      const user = await make.user();

      const created = await service.create(user.id, {
        name: 'Emergency Fund',
        targetAmount: 10000,
        deadline: '2027-01-01',
        icon: 'shield',
        color: '#10B981',
      });

      expect(await storedGoal(created.id)).toMatchObject({
        userId: user.id,
        name: 'Emergency Fund',
        targetAmount: '10000.0000',
        currentAmount: '0.0000',
        deadline: '2027-01-01',
        icon: 'shield',
        color: '#10B981',
        isCompleted: false,
      });
    });

    it('stores a goal with only the required fields', async () => {
      const user = await make.user();

      const created = await service.create(user.id, { name: 'Simple Goal', targetAmount: 1000 });

      expect(await storedGoal(created.id)).toMatchObject({
        name: 'Simple Goal',
        deadline: null,
        icon: null,
        color: null,
      });
    });
  });

  describe('update', () => {
    it('changes the given fields and keeps the rest', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id);

      await service.update(user.id, goal.id, { targetAmount: 8000 });

      expect(await storedGoal(goal.id)).toMatchObject({
        name: 'Vacation Fund',
        targetAmount: '8000.0000',
        currentAmount: '2500.0000',
      });
    });

    it('throws NotFound and changes nothing for another user’s goal', async () => {
      const user = await make.user();
      const other = await make.user();
      const theirs = await goalFor(other.id);

      await expect(service.update(user.id, theirs.id, { name: 'Mine now' })).rejects.toThrow(
        NotFoundException,
      );
      expect((await storedGoal(theirs.id)).name).toBe('Vacation Fund');
    });
  });

  describe('remove', () => {
    it('deletes the goal and its contributions', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id);
      await service.addContribution(user.id, goal.id, 50);

      await service.remove(user.id, goal.id);

      expect(await t.db.select().from(savingsGoals).where(eq(savingsGoals.id, goal.id))).toEqual(
        [],
      );
      expect(
        await t.db
          .select()
          .from(savingsContributions)
          .where(eq(savingsContributions.goalId, goal.id)),
      ).toEqual([]);
    });

    it('throws NotFound for another user’s goal and keeps it', async () => {
      const user = await make.user();
      const other = await make.user();
      const theirs = await goalFor(other.id);

      await expect(service.remove(user.id, theirs.id)).rejects.toThrow(NotFoundException);
      expect(await storedGoal(theirs.id)).toBeDefined();
    });
  });

  describe('addContribution', () => {
    it('records the contribution and adds it to the saved amount', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id);

      const contribution = await service.addContribution(
        user.id,
        goal.id,
        500,
        'Monthly savings',
        '2026-02-01',
      );

      expect(contribution).toMatchObject({
        goalId: goal.id,
        amount: 500,
        note: 'Monthly savings',
        date: '2026-02-01',
      });
      expect(await storedGoal(goal.id)).toMatchObject({
        currentAmount: '3000.0000',
        isCompleted: false,
      });
    });

    it('dates the contribution today when no date is given', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id);

      const contribution = await service.addContribution(user.id, goal.id, 200);

      expect(contribution.date).toBe(new Date().toISOString().slice(0, 10));
    });

    it('marks the goal completed when the contribution reaches the target', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id, { currentAmount: 4500 });

      await service.addContribution(user.id, goal.id, 500);

      const stored = await storedGoal(goal.id);
      expect(stored).toMatchObject({ currentAmount: '5000.0000', isCompleted: true });
      expect(stored.completedAt).not.toBeNull();
    });

    it('does not mark the goal completed while short of the target', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id);

      await service.addContribution(user.id, goal.id, 100);

      expect(await storedGoal(goal.id)).toMatchObject({
        currentAmount: '2600.0000',
        isCompleted: false,
        completedAt: null,
      });
    });

    it('adds cents exactly', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id, { currentAmount: 0 });

      for (const cents of [0.1, 0.2, 0.1, 0.2, 0.1]) {
        await service.addContribution(user.id, goal.id, cents);
      }

      expect((await storedGoal(goal.id)).currentAmount).toBe('0.7000');
    });

    it('throws NotFound for another user’s goal and records nothing', async () => {
      const user = await make.user();
      const other = await make.user();
      const theirs = await goalFor(other.id);

      await expect(service.addContribution(user.id, theirs.id, 10)).rejects.toThrow(
        NotFoundException,
      );
      expect((await storedGoal(theirs.id)).currentAmount).toBe('2500.0000');
    });
  });

  describe('removeContribution', () => {
    it('removes the contribution and takes it off the saved amount', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id);
      const contribution = await service.addContribution(user.id, goal.id, 500);

      await service.removeContribution(user.id, goal.id, contribution.id);

      expect((await storedGoal(goal.id)).currentAmount).toBe('2500.0000');
      expect((await service.findById(user.id, goal.id)).contributions).toEqual([]);
    });

    it('re-opens a goal that the removed contribution had completed', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id, { currentAmount: 4500 });
      const contribution = await service.addContribution(user.id, goal.id, 500);
      expect((await storedGoal(goal.id)).isCompleted).toBe(true);

      await service.removeContribution(user.id, goal.id, contribution.id);

      expect(await storedGoal(goal.id)).toMatchObject({
        currentAmount: '4500.0000',
        isCompleted: false,
        completedAt: null,
      });
    });

    it('never takes the saved amount below zero', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id, { currentAmount: 100 });
      const [contribution] = await t.db
        .insert(savingsContributions)
        .values({ goalId: goal.id, amount: 500, date: '2026-02-01' })
        .returning();

      await service.removeContribution(user.id, goal.id, contribution!.id);

      expect((await storedGoal(goal.id)).currentAmount).toBe('0.0000');
    });

    it('throws NotFound for an unknown contribution, or one of another goal', async () => {
      const user = await make.user();
      const goal = await goalFor(user.id);
      const otherGoal = await goalFor(user.id);
      const elsewhere = await service.addContribution(user.id, otherGoal.id, 50);

      await expect(service.removeContribution(user.id, goal.id, 'non-existent')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.removeContribution(user.id, goal.id, elsewhere.id)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getSummary', () => {
    it('totals saved and target across the user’s goals and counts active and completed', async () => {
      const user = await make.user();
      const other = await make.user();
      await goalFor(user.id, { currentAmount: 2000, targetAmount: 5000 });
      await goalFor(user.id, { currentAmount: 3000, targetAmount: 3000, isCompleted: true });
      await goalFor(user.id, { currentAmount: 500, targetAmount: 2000 });
      await goalFor(other.id, { currentAmount: 9999, targetAmount: 9999 });

      const result = await service.getSummary(user.id);

      expect(result).toMatchObject({
        totalSaved: 5500,
        totalTarget: 10000,
        activeGoals: 2,
        completedGoals: 1,
      });
      expect(result.savingsRate).toBeCloseTo(55, 1);
    });

    it('is all zeros for a user without goals or with zero targets', async () => {
      const user = await make.user();
      const zero = {
        totalSaved: 0,
        totalTarget: 0,
        activeGoals: 0,
        completedGoals: 0,
        savingsRate: 0,
      };
      expect(await service.getSummary(user.id)).toEqual(zero);

      await goalFor(user.id, { currentAmount: 0, targetAmount: 0 });
      expect(await service.getSummary(user.id)).toMatchObject({ savingsRate: 0, totalTarget: 0 });
    });
  });
});
