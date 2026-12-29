import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { eq, and, gte, lte, sql, inArray, isNull, or } from 'drizzle-orm';
import { DATABASE_TOKEN, type DrizzleDB } from '../../database/database.module';
import { CacheService } from '../../common/cache/cache.service';
import * as schema from '../../database/schema';
import { firstRow } from '../../common/db/first-row';
import {
  DEFAULT_ALERT_THRESHOLDS,
  type BudgetRow,
  type BudgetSummary,
  type BudgetWithSpent,
  computeBudgetProgress,
  computeRollover,
  summarizeBudgets,
} from './budget-progress';
import { calendarDay } from '../../common/calendar-day';

export type { BudgetSummary, BudgetWithSpent } from './budget-progress';

// ── Constants ───────────────────────────────────────────────────────

const VALID_PERIODS = ['weekly', 'biweekly', 'monthly', 'quarterly', 'annual'] as const;
type BudgetPeriod = (typeof VALID_PERIODS)[number];

const VALID_BUDGET_TYPES = ['category', 'overall'] as const;
type BudgetType = (typeof VALID_BUDGET_TYPES)[number];

// ── Interfaces ──────────────────────────────────────────────────────

export interface BudgetAlert {
  budgetId: string;
  budgetName: string;
  thresholdPercent: number;
  actualPercent: number;
  spent: number;
  budgetAmount: number;
  severity: 'info' | 'warning' | 'danger' | 'critical';
}

export interface CreateBudgetInput {
  categoryId?: string;
  householdId?: string;
  name?: string;
  budgetType?: string;
  amount: number;
  period: string;
  rollover?: boolean;
  rolloverCap?: number;
  alertThresholds?: number[];
  startDate?: string;
}

export interface UpdateBudgetInput {
  name?: string;
  amount?: number;
  period?: string;
  rollover?: boolean;
  rolloverCap?: number;
  isActive?: boolean;
  alertThresholds?: number[];
}

// ── Service ─────────────────────────────────────────────────────────

@Injectable()
export class BudgetsService {
  private readonly logger = new Logger(BudgetsService.name);

  constructor(
    @Inject(DATABASE_TOKEN) private db: DrizzleDB,
    private readonly cacheService: CacheService,
  ) {}

  /**
   * Invalidate budget-related caches for a user after mutations.
   */
  private async invalidateBudgetCaches(userId: string): Promise<void> {
    await Promise.all([
      this.cacheService.delPattern(`budgets:${userId}:*`),
      this.cacheService.delPattern(`analytics:${userId}:*`),
    ]);
  }

  // ── CRUD ──────────────────────────────────────────────────────────

  async create(userId: string, data: CreateBudgetInput) {
    const normalizedPeriod = this.validatePeriod(data.period);
    this.validateAmount(data.amount);

    const budgetType = (data.budgetType as BudgetType) || 'category';
    if (!(VALID_BUDGET_TYPES as readonly string[]).includes(budgetType)) {
      throw new BadRequestException(
        `Invalid budget type. Must be one of: ${VALID_BUDGET_TYPES.join(', ')}`,
      );
    }

    if (budgetType === 'category' && !data.categoryId) {
      throw new BadRequestException('categoryId is required for category-type budgets');
    }

    // Prevent duplicate category budgets for the same period
    if (budgetType === 'category' && data.categoryId) {
      const existing = await this.db
        .select({ id: schema.budgets.id })
        .from(schema.budgets)
        .where(
          and(
            eq(schema.budgets.userId, userId),
            eq(schema.budgets.categoryId, data.categoryId),
            eq(schema.budgets.period, normalizedPeriod),
            eq(schema.budgets.isActive, true),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        throw new ConflictException(
          'A budget already exists for this category and period. Update the existing budget instead.',
        );
      }
    }

    // A budget may only be attached to a household the caller belongs to
    if (data.householdId) {
      const [membership] = await this.db
        .select({ id: schema.householdMembers.id })
        .from(schema.householdMembers)
        .where(
          and(
            eq(schema.householdMembers.householdId, data.householdId),
            eq(schema.householdMembers.userId, userId),
          ),
        )
        .limit(1);
      if (!membership) {
        throw new BadRequestException('Household not found');
      }
    }

    const thresholds = data.alertThresholds ?? DEFAULT_ALERT_THRESHOLDS;

    const budget = firstRow(
      await this.db
        .insert(schema.budgets)
        .values({
          userId,
          categoryId: budgetType === 'category' ? data.categoryId : null,
          householdId: data.householdId ?? null,
          name: data.name ?? null,
          budgetType,
          amount: data.amount,
          period: normalizedPeriod,
          rollover: data.rollover ?? false,
          rolloverCap: data.rolloverCap ?? null,
          isActive: true,
          alertThresholds: JSON.stringify(thresholds),
          startDate: data.startDate ?? null,
        })
        .returning(),
    );

    await this.invalidateBudgetCaches(userId);
    return budget;
  }

  async findById(userId: string, id: string) {
    const [budget] = await this.db
      .select()
      .from(schema.budgets)
      .where(and(eq(schema.budgets.id, id), eq(schema.budgets.userId, userId)))
      .limit(1);

    if (!budget) throw new NotFoundException('Budget not found');
    return budget;
  }

  async update(userId: string, id: string, data: UpdateBudgetInput) {
    await this.findById(userId, id);

    const normalizedPeriod = data.period ? this.validatePeriod(data.period) : undefined;
    if (data.amount !== undefined) this.validateAmount(data.amount);

    const updatePayload: Record<string, unknown> = {
      updatedAt: new Date(),
    };
    if (data.name !== undefined) updatePayload.name = data.name;
    if (data.amount !== undefined) updatePayload.amount = data.amount;
    if (normalizedPeriod !== undefined) updatePayload.period = normalizedPeriod;
    if (data.rollover !== undefined) updatePayload.rollover = data.rollover;
    if (data.rolloverCap !== undefined) updatePayload.rolloverCap = data.rolloverCap;
    if (data.isActive !== undefined) updatePayload.isActive = data.isActive;
    if (data.alertThresholds !== undefined)
      updatePayload.alertThresholds = JSON.stringify(data.alertThresholds);

    const [updated] = await this.db
      .update(schema.budgets)
      .set(updatePayload)
      .where(and(eq(schema.budgets.id, id), eq(schema.budgets.userId, userId)))
      .returning();

    await this.invalidateBudgetCaches(userId);
    return updated;
  }

  async remove(userId: string, id: string) {
    await this.findById(userId, id);
    await this.db
      .delete(schema.budgets)
      .where(and(eq(schema.budgets.id, id), eq(schema.budgets.userId, userId)));
    await this.invalidateBudgetCaches(userId);
  }

  // ── List with real-time spent computation ─────────────────────────

  async findAll(
    userId: string,
    options?: { includeInactive?: boolean; householdId?: string },
  ): Promise<BudgetWithSpent[]> {
    const conditions = [eq(schema.budgets.userId, userId)];
    if (!options?.includeInactive) {
      conditions.push(eq(schema.budgets.isActive, true));
    }
    if (options?.householdId) {
      conditions.push(eq(schema.budgets.householdId, options.householdId));
    }

    const budgets = await this.db
      .select({
        id: schema.budgets.id,
        name: schema.budgets.name,
        budgetType: schema.budgets.budgetType,
        categoryId: schema.budgets.categoryId,
        householdId: schema.budgets.householdId,
        amount: schema.budgets.amount,
        period: schema.budgets.period,
        rollover: schema.budgets.rollover,
        rolloverCap: schema.budgets.rolloverCap,
        isActive: schema.budgets.isActive,
        alertThresholds: schema.budgets.alertThresholds,
        startDate: schema.budgets.startDate,
        categoryName: schema.categories.name,
        categoryColor: schema.categories.color,
        categoryIcon: schema.categories.icon,
      })
      .from(schema.budgets)
      .leftJoin(schema.categories, eq(schema.budgets.categoryId, schema.categories.id))
      .where(and(...conditions))
      .orderBy(schema.categories.sortOrder);

    const now = new Date();
    const results: BudgetWithSpent[] = [];

    for (const budget of budgets) {
      const row = this.toBudgetRow(budget);
      const { start, end } = this.getPeriodDates(row.period, now, budget.startDate ?? undefined);

      let spent: number;
      if (budget.budgetType === 'overall') {
        spent = await this.getTotalSpent(userId, start, end);
      } else {
        spent = await this.getSpentForCategory(userId, budget.categoryId!, start, end);
      }

      const rolloverAmount = budget.rollover ? await this.getRolloverAmount(budget.id, start) : 0;

      results.push(computeBudgetProgress(row, { start, end }, spent, rolloverAmount, now));
    }

    return results;
  }

  // ── Summary ───────────────────────────────────────────────────────

  async getSummary(userId: string): Promise<BudgetSummary> {
    return summarizeBudgets(await this.findAll(userId));
  }

  // ── Progressive Alerts ────────────────────────────────────────────

  async getActiveAlerts(userId: string): Promise<BudgetAlert[]> {
    const budgets = await this.findAll(userId);
    const alerts: BudgetAlert[] = [];

    for (const budget of budgets) {
      const thresholds = budget.alertThresholds;
      for (const threshold of thresholds) {
        if (budget.percentUsed >= threshold) {
          // Check if this alert was already sent for this period
          const existing = await this.db
            .select({ id: schema.budgetAlerts.id })
            .from(schema.budgetAlerts)
            .where(
              and(
                eq(schema.budgetAlerts.budgetId, budget.id),
                eq(schema.budgetAlerts.thresholdPercent, threshold),
                eq(schema.budgetAlerts.periodStart, budget.periodStart),
              ),
            )
            .limit(1);

          if (existing.length === 0) {
            // Record the alert
            await this.db.insert(schema.budgetAlerts).values({
              budgetId: budget.id,
              userId,
              thresholdPercent: threshold,
              actualPercent: budget.percentUsed,
              periodStart: budget.periodStart,
            });

            alerts.push({
              budgetId: budget.id,
              budgetName: budget.name || budget.categoryName || 'Overall Spending',
              thresholdPercent: threshold,
              actualPercent: budget.percentUsed,
              spent: budget.spent,
              budgetAmount: budget.effectiveBudget,
              severity: this.getAlertSeverity(threshold),
            });
          }
        }
      }
    }

    return alerts;
  }

  // ── Rollover Processing ───────────────────────────────────────────

  /** Carries last period's result into this one for every user with a rollover budget. */
  async processAllRollovers(): Promise<number> {
    const owners = await this.db
      .selectDistinct({ userId: schema.budgets.userId })
      .from(schema.budgets)
      .where(and(eq(schema.budgets.rollover, true), eq(schema.budgets.isActive, true)));

    let processed = 0;
    for (const { userId } of owners) {
      try {
        processed += (await this.processRollovers(userId)).length;
      } catch (error) {
        this.logger.error(`Budget rollover failed for user ${userId}: ${error}`);
      }
    }
    return processed;
  }

  async processRollovers(userId: string) {
    const budgets = await this.db
      .select()
      .from(schema.budgets)
      .where(
        and(
          eq(schema.budgets.userId, userId),
          eq(schema.budgets.rollover, true),
          eq(schema.budgets.isActive, true),
        ),
      );

    const results = [];
    const now = new Date();

    for (const budget of budgets) {
      const { period, amount, rolloverCap } = this.toBudgetRow(budget);
      const { start: prevStart, end: prevEnd } = this.getPreviousPeriodDates(period, now);
      const { start: currStart, end: currEnd } = this.getPeriodDates(period, now);

      // A budget that did not exist last period has no surplus from it.
      if (budget.createdAt >= new Date(currStart)) continue;

      let spent: number;
      if (budget.budgetType === 'overall') {
        spent = await this.getTotalSpent(userId, prevStart, prevEnd);
      } else if (budget.categoryId) {
        spent = await this.getSpentForCategory(userId, budget.categoryId, prevStart, prevEnd);
      } else {
        continue;
      }

      const rollover = computeRollover(amount, spent, rolloverCap);

      // Upsert budget period record
      const existing = await this.db
        .select({ id: schema.budgetPeriods.id })
        .from(schema.budgetPeriods)
        .where(
          and(
            eq(schema.budgetPeriods.budgetId, budget.id),
            eq(schema.budgetPeriods.startDate, currStart),
          ),
        )
        .limit(1);

      const [existingPeriod] = existing;
      if (existingPeriod) {
        await this.db
          .update(schema.budgetPeriods)
          .set({ rolloverAmount: rollover })
          .where(eq(schema.budgetPeriods.id, existingPeriod.id));
      } else {
        await this.db.insert(schema.budgetPeriods).values({
          budgetId: budget.id,
          startDate: currStart,
          endDate: currEnd,
          budgetedAmount: amount,
          rolloverAmount: rollover,
          spentAmount: 0,
        });
      }

      results.push({
        budgetId: budget.id,
        previousPeriodSpent: spent,
        rolloverAmount: rollover,
        newEffectiveBudget: amount + rollover,
      });
    }

    return results;
  }

  // ── Household budgets ─────────────────────────────────────────────

  async findHouseholdBudgets(householdId: string): Promise<BudgetWithSpent[]> {
    // Get all members of the household
    const members = await this.db
      .select({ userId: schema.householdMembers.userId })
      .from(schema.householdMembers)
      .where(eq(schema.householdMembers.householdId, householdId));

    if (members.length === 0) return [];

    const memberIds = members.map((m) => m.userId);

    // Get budgets shared with this household
    const budgets = await this.db
      .select({
        id: schema.budgets.id,
        name: schema.budgets.name,
        budgetType: schema.budgets.budgetType,
        categoryId: schema.budgets.categoryId,
        householdId: schema.budgets.householdId,
        amount: schema.budgets.amount,
        period: schema.budgets.period,
        rollover: schema.budgets.rollover,
        rolloverCap: schema.budgets.rolloverCap,
        isActive: schema.budgets.isActive,
        alertThresholds: schema.budgets.alertThresholds,
        startDate: schema.budgets.startDate,
        userId: schema.budgets.userId,
        categoryName: schema.categories.name,
        categoryColor: schema.categories.color,
        categoryIcon: schema.categories.icon,
      })
      .from(schema.budgets)
      .leftJoin(schema.categories, eq(schema.budgets.categoryId, schema.categories.id))
      .where(and(eq(schema.budgets.householdId, householdId), eq(schema.budgets.isActive, true)))
      .orderBy(schema.categories.sortOrder);

    const now = new Date();
    const results: BudgetWithSpent[] = [];

    for (const budget of budgets) {
      const row = this.toBudgetRow(budget);
      const { start, end } = this.getPeriodDates(row.period, now, budget.startDate ?? undefined);

      // Aggregate spending from all household members
      let totalSpent = 0;
      for (const memberId of memberIds) {
        if (budget.budgetType === 'overall') {
          totalSpent += await this.getTotalSpent(memberId, start, end);
        } else if (budget.categoryId) {
          totalSpent += await this.getSpentForCategory(memberId, budget.categoryId, start, end);
        }
      }

      const rolloverAmount = budget.rollover ? await this.getRolloverAmount(budget.id, start) : 0;

      results.push(computeBudgetProgress(row, { start, end }, totalSpent, rolloverAmount, now));
    }

    return results;
  }

  // ── Forecast: predict end-of-period spending ──────────────────────

  async forecastEndOfPeriod(userId: string): Promise<
    Array<{
      budgetId: string;
      budgetName: string;
      currentSpent: number;
      budgetAmount: number;
      projectedSpend: number;
      projectedSurplus: number;
      daysRemaining: number;
      dailyAllowance: number;
      status: 'on_track' | 'at_risk' | 'over_budget';
    }>
  > {
    const budgets = await this.findAll(userId);

    return budgets.map((b) => {
      const dailyAllowance = b.daysRemaining > 0 ? b.remaining / b.daysRemaining : 0;

      let status: 'on_track' | 'at_risk' | 'over_budget';
      if (b.percentUsed >= 100) {
        status = 'over_budget';
      } else if (b.projectedSpend > b.effectiveBudget) {
        status = 'at_risk';
      } else {
        status = 'on_track';
      }

      return {
        budgetId: b.id,
        budgetName: b.name || b.categoryName || 'Overall',
        currentSpent: b.spent,
        budgetAmount: b.effectiveBudget,
        projectedSpend: b.projectedSpend,
        projectedSurplus: Math.round((b.effectiveBudget - b.projectedSpend) * 100) / 100,
        daysRemaining: b.daysRemaining,
        dailyAllowance: Math.round(Math.max(0, dailyAllowance) * 100) / 100,
        status,
      };
    });
  }

  // ── Private: Spending queries ─────────────────────────────────────

  async getSpentForCategory(
    userId: string,
    categoryId: string,
    startDate: string,
    endDate: string,
  ): Promise<number> {
    // Include child categories in the count
    const childCategories = await this.db
      .select({ id: schema.categories.id })
      .from(schema.categories)
      .where(eq(schema.categories.parentId, categoryId));

    const categoryIds = [categoryId, ...childCategories.map((c) => c.id)];

    const [result] = await this.db
      .select({
        total:
          sql<number>`COALESCE(SUM(CASE WHEN ${schema.transactions.amount} > 0 THEN ${schema.transactions.amount} ELSE 0 END), 0)`.as(
            'total',
          ),
      })
      .from(schema.transactions)
      .where(
        and(
          eq(schema.transactions.userId, userId),
          sql`${schema.transactions.categoryId} IN (${sql.join(
            categoryIds.map((id) => sql`${id}`),
            sql`, `,
          )})`,
          gte(schema.transactions.date, startDate),
          lte(schema.transactions.date, endDate),
          eq(schema.transactions.pending, false),
        ),
      );

    return Number(result?.total) || 0;
  }

  private async getTotalSpent(userId: string, startDate: string, endDate: string): Promise<number> {
    const [result] = await this.db
      .select({
        total:
          sql<number>`COALESCE(SUM(CASE WHEN ${schema.transactions.amount} > 0 THEN ${schema.transactions.amount} ELSE 0 END), 0)`.as(
            'total',
          ),
      })
      .from(schema.transactions)
      .where(
        and(
          eq(schema.transactions.userId, userId),
          gte(schema.transactions.date, startDate),
          lte(schema.transactions.date, endDate),
          eq(schema.transactions.pending, false),
        ),
      );

    return Number(result?.total) || 0;
  }

  private async getRolloverAmount(budgetId: string, currentPeriodStart: string): Promise<number> {
    const [period] = await this.db
      .select({ rolloverAmount: schema.budgetPeriods.rolloverAmount })
      .from(schema.budgetPeriods)
      .where(
        and(
          eq(schema.budgetPeriods.budgetId, budgetId),
          eq(schema.budgetPeriods.startDate, currentPeriodStart),
        ),
      )
      .limit(1);

    return Number(period?.rolloverAmount) || 0;
  }

  /** A stored budget with its money as numbers and the legacy `yearly` period renamed. */
  private toBudgetRow<T extends Pick<BudgetRow, 'amount' | 'rolloverCap' | 'period'>>(
    budget: T,
  ): T {
    return {
      ...budget,
      amount: Number(budget.amount),
      rolloverCap: budget.rolloverCap === null ? null : Number(budget.rolloverCap),
      period: this.normalizePeriod(budget.period),
    };
  }

  // ── Private: Period date calculations ─────────────────────────────

  getPeriodDates(
    period: string,
    now: Date = new Date(),
    customStart?: string,
  ): { start: string; end: string } {
    switch (period) {
      case 'weekly': {
        const dayOfWeek = now.getDay();
        const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        const start = new Date(now);
        start.setDate(now.getDate() + mondayOffset);
        const end = new Date(start);
        end.setDate(start.getDate() + 6);
        return { start: calendarDay(start), end: calendarDay(end) };
      }
      case 'biweekly': {
        // Use a reference epoch (Jan 1 2024 was a Monday) to determine which biweekly period
        const epoch = new Date(2024, 0, 1);
        const daysSinceEpoch =
          (Date.parse(calendarDay(now)) - Date.parse('2024-01-01')) / (1000 * 60 * 60 * 24);
        const biweekNum = Math.floor(daysSinceEpoch / 14);
        const start = new Date(epoch);
        start.setDate(epoch.getDate() + biweekNum * 14);
        const end = new Date(start);
        end.setDate(start.getDate() + 13);
        return { start: calendarDay(start), end: calendarDay(end) };
      }
      case 'monthly': {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        return { start: calendarDay(start), end: calendarDay(end) };
      }
      case 'quarterly': {
        const quarter = Math.floor(now.getMonth() / 3);
        const start = new Date(now.getFullYear(), quarter * 3, 1);
        const end = new Date(now.getFullYear(), quarter * 3 + 3, 0);
        return { start: calendarDay(start), end: calendarDay(end) };
      }
      case 'annual': {
        return {
          start: `${now.getFullYear()}-01-01`,
          end: `${now.getFullYear()}-12-31`,
        };
      }
      default:
        return this.getPeriodDates('monthly', now);
    }
  }

  getPreviousPeriodDates(period: string, now: Date = new Date()): { start: string; end: string } {
    switch (period) {
      case 'weekly': {
        const dayOfWeek = now.getDay();
        const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        const thisMonday = new Date(now);
        thisMonday.setDate(now.getDate() + mondayOffset);
        const prevMonday = new Date(thisMonday);
        prevMonday.setDate(thisMonday.getDate() - 7);
        const prevSunday = new Date(prevMonday);
        prevSunday.setDate(prevMonday.getDate() + 6);
        return { start: calendarDay(prevMonday), end: calendarDay(prevSunday) };
      }
      case 'biweekly': {
        const epoch = new Date(2024, 0, 1);
        const daysSinceEpoch =
          (Date.parse(calendarDay(now)) - Date.parse('2024-01-01')) / (1000 * 60 * 60 * 24);
        const biweekNum = Math.floor(daysSinceEpoch / 14) - 1;
        const start = new Date(epoch);
        start.setDate(epoch.getDate() + biweekNum * 14);
        const end = new Date(start);
        end.setDate(start.getDate() + 13);
        return { start: calendarDay(start), end: calendarDay(end) };
      }
      case 'monthly': {
        const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const end = new Date(now.getFullYear(), now.getMonth(), 0);
        return { start: calendarDay(prevMonth), end: calendarDay(end) };
      }
      case 'quarterly': {
        const quarter = Math.floor(now.getMonth() / 3) - 1;
        const year = quarter < 0 ? now.getFullYear() - 1 : now.getFullYear();
        const q = quarter < 0 ? 3 : quarter;
        const start = new Date(year, q * 3, 1);
        const end = new Date(year, q * 3 + 3, 0);
        return { start: calendarDay(start), end: calendarDay(end) };
      }
      case 'annual': {
        const prevYear = now.getFullYear() - 1;
        return {
          start: `${prevYear}-01-01`,
          end: `${prevYear}-12-31`,
        };
      }
      default:
        return this.getPreviousPeriodDates('monthly', now);
    }
  }

  // ── Private: Validation ───────────────────────────────────────────

  private validatePeriod(period: string) {
    const normalizedPeriod = this.normalizePeriod(period);

    if (!VALID_PERIODS.includes(normalizedPeriod)) {
      throw new BadRequestException(`Invalid period. Must be one of: ${VALID_PERIODS.join(', ')}`);
    }

    return normalizedPeriod;
  }

  private normalizePeriod(period: string): BudgetPeriod {
    if (period === 'yearly') {
      return 'annual';
    }

    return period as BudgetPeriod;
  }

  private validateAmount(amount: number) {
    if (typeof amount !== 'number' || amount <= 0) {
      throw new BadRequestException('Budget amount must be a positive number');
    }
    if (amount > 999999999) {
      throw new BadRequestException('Budget amount exceeds maximum limit');
    }
  }

  private getAlertSeverity(threshold: number): 'info' | 'warning' | 'danger' | 'critical' {
    if (threshold <= 50) return 'info';
    if (threshold <= 75) return 'warning';
    if (threshold <= 100) return 'danger';
    return 'critical';
  }
}
