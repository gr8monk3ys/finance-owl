import type { BudgetSummary } from '../types';

/**
 * Budget status counts as the backend defines them in GET /budgets/summary
 * (on track = projected spend within budget), so web and mobile agree.
 */
export function budgetStatusCounts(summary: BudgetSummary) {
  return {
    onTrack: summary.onTrackCount,
    atRisk: summary.budgetCount - summary.onTrackCount - summary.overBudgetCount,
    overBudget: summary.overBudgetCount,
  };
}
