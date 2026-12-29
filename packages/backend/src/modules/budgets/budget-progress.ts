import { z } from 'zod';
import type { budgets } from '../../database/schema';
import { calendarDay } from '../../common/calendar-day';

/**
 * The arithmetic behind budgets, on rows that are already loaded. No database: BudgetsService
 * runs the queries and passes the numbers in.
 */

const alertThresholdsSchema = z.array(z.number());

export const DEFAULT_ALERT_THRESHOLDS = [50, 75, 90, 100, 110];

const DAY_MS = 24 * 60 * 60 * 1000;

export interface BudgetWithSpent {
  id: string;
  name: string | null;
  budgetType: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
  householdId: string | null;
  amount: number;
  period: string;
  rollover: boolean;
  rolloverCap: number | null;
  isActive: boolean;
  alertThresholds: number[];
  spent: number;
  remaining: number;
  percentUsed: number;
  rolloverAmount: number;
  effectiveBudget: number;
  periodStart: string;
  periodEnd: string;
  daysRemaining: number;
  projectedSpend: number;
  onTrack: boolean;
}

export interface BudgetSummary {
  totalBudgeted: number;
  totalSpent: number;
  totalRemaining: number;
  percentUsed: number;
  budgetCount: number;
  overBudgetCount: number;
  onTrackCount: number;
  projectedTotalSpend: number;
  projectedSurplusOrDeficit: number;
}

/** A budget joined with its category. */
export type BudgetRow = Pick<
  typeof budgets.$inferSelect,
  | 'id'
  | 'name'
  | 'budgetType'
  | 'categoryId'
  | 'householdId'
  | 'amount'
  | 'period'
  | 'rollover'
  | 'rolloverCap'
  | 'isActive'
  | 'alertThresholds'
> & {
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
};

const roundCents = (value: number) => Math.round(value * 100) / 100;

const daysBetween = (from: Date, to: Date) => Math.ceil((to.getTime() - from.getTime()) / DAY_MS);

function parseThresholds(stored: string | null): number[] {
  try {
    return stored ? alertThresholdsSchema.parse(JSON.parse(stored)) : DEFAULT_ALERT_THRESHOLDS;
  } catch {
    return DEFAULT_ALERT_THRESHOLDS;
  }
}

/** Where a budget stands in its period, and where it ends up at the current daily rate. */
export function computeBudgetProgress(
  budget: BudgetRow,
  period: { start: string; end: string },
  spent: number,
  rolloverAmount: number,
  now: Date,
): BudgetWithSpent {
  const effectiveBudget = budget.amount + rolloverAmount;

  const start = new Date(period.start);
  const end = new Date(period.end);
  const today = new Date(calendarDay(now));
  const totalDays = Math.max(1, daysBetween(start, end) + 1);
  const daysElapsed = Math.max(1, daysBetween(start, today) + 1);
  const projectedSpend = (spent / daysElapsed) * totalDays;

  return {
    id: budget.id,
    name:
      budget.name ?? (budget.budgetType === 'overall' ? 'Overall Spending' : budget.categoryName),
    budgetType: budget.budgetType,
    categoryId: budget.categoryId,
    categoryName: budget.categoryName,
    categoryColor: budget.categoryColor,
    categoryIcon: budget.categoryIcon,
    householdId: budget.householdId,
    amount: budget.amount,
    period: budget.period,
    rollover: budget.rollover,
    rolloverCap: budget.rolloverCap,
    isActive: budget.isActive,
    alertThresholds: parseThresholds(budget.alertThresholds),
    spent,
    remaining: effectiveBudget - spent,
    percentUsed: effectiveBudget > 0 ? roundCents((spent / effectiveBudget) * 100) : 0,
    rolloverAmount,
    effectiveBudget,
    periodStart: period.start,
    periodEnd: period.end,
    daysRemaining: Math.max(0, daysBetween(today, end)),
    projectedSpend: roundCents(projectedSpend),
    onTrack: projectedSpend <= effectiveBudget,
  };
}

export function summarizeBudgets(budgets: BudgetWithSpent[]): BudgetSummary {
  const sum = (pick: (budget: BudgetWithSpent) => number) =>
    budgets.reduce((total, budget) => total + pick(budget), 0);

  const totalBudgeted = sum((b) => b.effectiveBudget);
  const totalSpent = sum((b) => b.spent);
  const projectedTotalSpend = sum((b) => b.projectedSpend);

  return {
    totalBudgeted,
    totalSpent,
    totalRemaining: totalBudgeted - totalSpent,
    percentUsed: totalBudgeted > 0 ? roundCents((totalSpent / totalBudgeted) * 100) : 0,
    budgetCount: budgets.length,
    overBudgetCount: budgets.filter((b) => b.spent > b.effectiveBudget).length,
    onTrackCount: budgets.filter((b) => b.onTrack).length,
    projectedTotalSpend: roundCents(projectedTotalSpend),
    projectedSurplusOrDeficit: roundCents(totalBudgeted - projectedTotalSpend),
  };
}

/** What carries into the next period: at most the cap, and never a debt above one full budget. */
export function computeRollover(amount: number, spent: number, cap: number | null): number {
  return Math.max(-amount, Math.min(amount - spent, cap ?? Infinity));
}
