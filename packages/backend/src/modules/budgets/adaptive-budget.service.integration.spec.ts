import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { AdaptiveBudgetService } from './adaptive-budget.service';

const NOW = new Date('2026-11-15T12:00:00Z');

describe('AdaptiveBudgetService against Postgres', () => {
  let t: TestDatabase;
  let service: AdaptiveBudgetService;
  let make: ReturnType<typeof fixtures>;

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new AdaptiveBudgetService(t.db);
  });
  afterAll(() => t.close());

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  /** A user with one account, plus helpers to record monthly spending per category name. */
  async function setup() {
    const user = await make.user();
    const account = await make.account(user.id);
    const categories = new Map<string, string>();
    const category = async (name: string) => {
      if (!categories.has(name)) categories.set(name, (await make.category(user.id, { name })).id);
      return categories.get(name)!;
    };
    /** monthly('Rent', { '2026-08': 1000 }) records one transaction mid-month per entry. */
    const monthly = async (name: string, totals: Record<string, number>) => {
      const categoryId = await category(name);
      for (const [month, amount] of Object.entries(totals)) {
        await make.transaction(user.id, account.id, { amount, categoryId, date: `${month}-10` });
      }
      return categoryId;
    };
    const budget = async (name: string, amount: number) =>
      (
        await service['db']
          .insert(schema.budgets)
          .values({ userId: user.id, categoryId: await category(name), amount, period: 'monthly' })
          .returning()
      )[0]!;
    return { user, monthly, budget };
  }

  describe('suggestBudgets', () => {
    it('returns an empty array when there is no spending history', async () => {
      const { user } = await setup();
      expect(await service.suggestBudgets(user.id)).toEqual([]);
    });

    it('classifies confidence tiers and sorts by average spending descending', async () => {
      const { user, monthly } = await setup();
      await monthly('Rent', { '2026-08': 1000, '2026-09': 1000, '2026-10': 1000 });
      await monthly('Entertainment', { '2026-09': 100, '2026-10': 120 });
      await monthly('Misc', { '2026-10': 50 });
      await monthly('Old', { '2026-01': 9999 });

      const result = await service.suggestBudgets(user.id);

      expect(result.map((s) => [s.categoryName, s.confidence, s.suggestedAmount])).toEqual([
        ['Rent', 'high', 1100],
        ['Entertainment', 'medium', 130],
        ['Misc', 'low', 60],
      ]);
      expect(result[0]).toMatchObject({
        averageSpending: 1000,
        medianSpending: 1000,
        maxSpending: 1000,
      });
    });

    it('ignores pending transactions and refunds', async () => {
      const { user, monthly } = await setup();
      const categoryId = await monthly('Rent', { '2026-10': 100 });
      const account = await make.account(user.id);
      await make.transaction(user.id, account.id, {
        amount: 500,
        categoryId,
        date: '2026-10-11',
        pending: true,
      });
      await make.transaction(user.id, account.id, { amount: -40, categoryId, date: '2026-10-12' });

      const [rent] = await service.suggestBudgets(user.id);

      expect(rent?.averageSpending).toBe(100);
    });
  });

  describe('detectSeasonalPatterns', () => {
    it('ignores categories with fewer than 6 months of history', async () => {
      const { user, monthly } = await setup();
      await monthly('Gifts', { '2026-01': 100, '2026-02': 500 });
      expect(await service.detectSeasonalPatterns(user.id)).toEqual([]);
    });

    it('detects a holiday spike in December spending', async () => {
      const { user, monthly } = await setup();
      await monthly('Gifts', {
        '2026-01': 100,
        '2026-02': 100,
        '2026-03': 100,
        '2026-04': 100,
        '2025-11': 100,
        '2025-12': 200,
      });

      const result = await service.detectSeasonalPatterns(user.id);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        categoryName: 'Gifts',
        pattern: 'holiday_spike',
        affectedMonths: [12],
      });
      expect(result[0]?.recommendation).toContain('Gifts');
      expect(result[0]?.averageIncrease).toBeGreaterThan(25);
    });

    it('classifies a Jun-Aug spike as a summer pattern', async () => {
      const { user, monthly } = await setup();
      await monthly('Travel', {
        '2026-01': 100,
        '2026-02': 100,
        '2026-03': 100,
        '2026-04': 100,
        '2026-06': 200,
        '2026-07': 200,
      });

      const [travel] = await service.detectSeasonalPatterns(user.id);

      expect(travel?.pattern).toBe('summer_increase');
      expect([...(travel?.affectedMonths ?? [])].sort()).toEqual([6, 7]);
    });
  });

  describe('autoAdjustBudgets', () => {
    it('returns an empty array when the user has no budgets', async () => {
      const { user } = await setup();
      expect(await service.autoAdjustBudgets(user.id, 'moderate')).toEqual([]);
    });

    it('raises and persists a budget that is consistently overspent', async () => {
      const { user, monthly, budget } = await setup();
      const dining = await budget('Dining', 500);
      await monthly('Dining', { '2026-08': 600, '2026-09': 600, '2026-10': 600 });

      const result = await service.autoAdjustBudgets(user.id, 'moderate');

      // avg 600, overage 100, adjustment min(100 * 1.10, 500 * 0.10 * 3) = 110, ceil to $5
      expect(result).toEqual([
        expect.objectContaining({
          budgetId: dining.id,
          categoryName: 'Dining',
          previousAmount: 500,
          newAmount: 610,
        }),
      ]);
      expect(result[0]?.reason).toContain('exceeding budget');
      const [stored] = await t.db
        .select()
        .from(schema.budgets)
        .where(eq(schema.budgets.id, dining.id));
      expect(Number(stored?.amount)).toBe(610);
    });

    it('lowers a budget that is consistently underspent', async () => {
      const { user, monthly, budget } = await setup();
      await budget('Shopping', 1000);
      await monthly('Shopping', { '2026-08': 200, '2026-09': 200, '2026-10': 200 });

      const [result] = await service.autoAdjustBudgets(user.id, 'moderate');

      // surplus 800 * 0.07 * 3 = 168 -> ceil(832 / 5) * 5
      expect(result?.newAmount).toBe(835);
      expect(result?.changePercent).toBeLessThan(0);
      expect(result?.reason).toContain('below');
    });

    it('preemptively raises a budget with an upward trend nearing its limit', async () => {
      const { user, monthly, budget } = await setup();
      await budget('Groceries', 1000);
      await monthly('Groceries', { '2026-08': 700, '2026-09': 850, '2026-10': 1000 });

      const [result] = await service.autoAdjustBudgets(user.id, 'moderate');

      expect(result?.reason).toContain('Preemptive');
      expect(result?.newAmount).toBe(1100);
    });

    it('leaves a budget alone when spending does not warrant a change', async () => {
      const { user, monthly, budget } = await setup();
      const utilities = await budget('Utilities', 500);
      await monthly('Utilities', { '2026-08': 480, '2026-09': 480, '2026-10': 480 });

      expect(await service.autoAdjustBudgets(user.id, 'moderate')).toEqual([]);
      const [stored] = await t.db
        .select()
        .from(schema.budgets)
        .where(eq(schema.budgets.id, utilities.id));
      expect(Number(stored?.amount)).toBe(500);
    });
  });

  describe('predictNextMonth', () => {
    it('skips categories with fewer than 2 months of history', async () => {
      const { user, monthly } = await setup();
      await monthly('Rent', { '2026-10': 100 });
      expect(await service.predictNextMonth(user.id)).toEqual([]);
    });

    it('uses a weighted average when fewer than 3 months are available', async () => {
      const { user, monthly } = await setup();
      await monthly('Rent', { '2026-09': 100, '2026-10': 200 });

      const [rent] = await service.predictNextMonth(user.id);

      expect(rent?.trend).toBe('increasing');
      expect(rent?.predictedAmount).toBeCloseTo(166.67, 2);
      expect(rent?.monthOverMonthChange).toBeCloseTo(-16.7, 1);
    });

    it('extrapolates linearly from 3 months and never predicts negative spending', async () => {
      const { user, monthly } = await setup();
      await monthly('Travel', { '2026-08': 300, '2026-09': 150, '2026-10': 50 });

      const [travel] = await service.predictNextMonth(user.id);

      expect(travel?.trend).toBe('decreasing');
      expect(travel?.predictedAmount).toBe(0);
    });
  });

  describe('getBudgetInsights', () => {
    it('returns no insights when the user has no budgets or history', async () => {
      const { user } = await setup();
      expect(await service.getBudgetInsights(user.id)).toEqual([]);
    });

    it('flags a budget that has been exceeded this month', async () => {
      const { user, monthly, budget } = await setup();
      await budget('Dining', 500);
      await monthly('Dining', { '2026-11': 700 });

      const insights = await service.getBudgetInsights(user.id);

      expect(insights.find((i) => i.type === 'over_budget')).toMatchObject({
        categoryName: 'Dining',
        amount: 200,
        severity: 'warning',
      });
    });
  });
});
