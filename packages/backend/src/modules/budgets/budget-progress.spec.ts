import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type BudgetRow,
  computeBudgetProgress,
  computeRollover,
  summarizeBudgets,
} from './budget-progress';

const NOVEMBER = { start: '2026-11-01', end: '2026-11-30' };
const NOV_15 = new Date(2026, 10, 15, 12);

function budget(overrides: Partial<BudgetRow> = {}): BudgetRow {
  return {
    id: 'b1',
    name: null,
    budgetType: 'category',
    categoryId: 'food',
    householdId: null,
    amount: 600,
    period: 'monthly',
    rollover: false,
    rolloverCap: null,
    isActive: true,
    alertThresholds: null,
    categoryName: 'Food',
    categoryColor: null,
    categoryIcon: null,
    ...overrides,
  };
}

const progress = (overrides: Partial<BudgetRow>, spent: number, rollover = 0, now = NOV_15) =>
  computeBudgetProgress(budget(overrides), NOVEMBER, spent, rollover, now);

describe('computeBudgetProgress', () => {
  it('adds the rollover to what may be spent', () => {
    expect(progress({}, 240, 60)).toMatchObject({
      effectiveBudget: 660,
      remaining: 420,
      percentUsed: 36.36,
      rolloverAmount: 60,
    });
  });

  it('projects the daily rate so far over the whole period', () => {
    // 15 of 30 days gone.
    expect(progress({}, 240)).toMatchObject({
      projectedSpend: 480,
      onTrack: true,
      daysRemaining: 15,
    });
    expect(progress({}, 400)).toMatchObject({ projectedSpend: 800, onTrack: false });
  });

  it('has no days left once the period is over', () => {
    expect(progress({}, 600, 0, new Date(2026, 11, 4)).daysRemaining).toBe(0);
  });

  it('reports 0% instead of dividing by a budget that rollover has used up', () => {
    expect(progress({}, 50, -600)).toMatchObject({ percentUsed: 0, remaining: -50 });
  });

  it('falls back from its own name to the category, or to Overall Spending', () => {
    expect(progress({ name: 'Eating out' }, 0).name).toBe('Eating out');
    expect(progress({}, 0).name).toBe('Food');
    expect(progress({ budgetType: 'overall', categoryName: null }, 0).name).toBe(
      'Overall Spending',
    );
  });

  it('uses the default alert thresholds when the stored ones cannot be read', () => {
    const defaults = [50, 75, 90, 100, 110];
    expect(progress({ alertThresholds: '[80, 100]' }, 0).alertThresholds).toEqual([80, 100]);
    for (const stored of [null, 'not-json', '["80"]', '{}']) {
      expect(progress({ alertThresholds: stored }, 0).alertThresholds).toEqual(defaults);
    }
  });
});

describe.each(['UTC', 'America/Los_Angeles', 'Asia/Tokyo'])('on a server in %s', (zone) => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['just after midnight', 0, 5],
    ['at noon', 12, 0],
    ['just before midnight', 23, 55],
  ])('counts 15 of 30 days on 15 November %s', (_label, hour, minute) => {
    vi.stubEnv('TZ', zone);
    const now = new Date(2026, 10, 15, hour, minute);

    expect(progress({}, 240, 0, now)).toMatchObject({ projectedSpend: 480, daysRemaining: 15 });
  });
});

describe('summarizeBudgets', () => {
  it('totals the budgets and counts the ones over or on track', () => {
    const summary = summarizeBudgets([
      progress({}, 200), // projected 400 of 600
      progress({ amount: 100 }, 150), // over, projected 300 of 100
    ]);

    expect(summary).toEqual({
      totalBudgeted: 700,
      totalSpent: 350,
      totalRemaining: 350,
      percentUsed: 50,
      budgetCount: 2,
      overBudgetCount: 1,
      onTrackCount: 1,
      projectedTotalSpend: 700,
      projectedSurplusOrDeficit: 0,
    });
  });

  it('is all zeros without budgets', () => {
    expect(summarizeBudgets([])).toMatchObject({ totalBudgeted: 0, percentUsed: 0 });
  });
});

describe('computeRollover', () => {
  it('carries the surplus, up to the cap', () => {
    expect(computeRollover(1000, 600, null)).toBe(400);
    expect(computeRollover(1000, 400, 200)).toBe(200);
    expect(computeRollover(1000, 1000, 0)).toBe(0);
  });

  it('carries an overspend, but never more than one full budget', () => {
    expect(computeRollover(1000, 1250, 200)).toBe(-250);
    expect(computeRollover(1000, 5000, null)).toBe(-1000);
  });
});
