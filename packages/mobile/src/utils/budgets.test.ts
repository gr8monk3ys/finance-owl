/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { budgetStatusCounts } from './budgets';

test('uses the backend counts, not percent used', () => {
  // 3 budgets: one on track, one projected to overspend at 50% used, one already over.
  const counts = budgetStatusCounts({
    totalBudgeted: 300,
    totalSpent: 250,
    totalRemaining: 50,
    percentUsed: 83.33,
    budgetCount: 3,
    onTrackCount: 1,
    overBudgetCount: 1,
  });

  assert.deepEqual(counts, { onTrack: 1, atRisk: 1, overBudget: 1 });
});
