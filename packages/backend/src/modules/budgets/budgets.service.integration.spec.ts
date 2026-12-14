import { fromAny } from '@total-typescript/shoehorn';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { BudgetsService } from './budgets.service';

const NOW = new Date('2026-11-15T12:00:00Z');

describe('BudgetsService against Postgres', () => {
  let t: TestDatabase;
  let service: BudgetsService;
  let make: ReturnType<typeof fixtures>;
  const cache = { delPattern: vi.fn().mockResolvedValue(undefined) };

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new BudgetsService(t.db, fromAny(cache));
  });
  afterAll(() => t.close());

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    cache.delPattern.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  async function setup() {
    const user = await make.user();
    const account = await make.account(user.id);
    const groceries = await make.category(user.id, { name: 'Groceries' });
    const period = service.getPeriodDates('monthly', NOW);
    const spend = (amount: number, over: Partial<typeof schema.transactions.$inferInsert> = {}) =>
      make.transaction(user.id, account.id, {
        amount,
        categoryId: groceries.id,
        date: period.start,
        ...over,
      });
    return { user, account, groceries, period, spend };
  }

  describe('create', () => {
    it('stores a category budget with default thresholds and clears the user caches', async () => {
      const { user, groceries } = await setup();

      const created = await service.create(user.id, {
        categoryId: groceries.id,
        amount: 500,
        period: 'yearly',
      });

      expect(created).toMatchObject({ period: 'annual', rollover: false, isActive: true });
      expect(JSON.parse(created.alertThresholds!)).toEqual([50, 75, 90, 100, 110]);
      expect(cache.delPattern).toHaveBeenCalledWith(`budgets:${user.id}:*`);
    });

    it('rejects a second active budget for the same category and period', async () => {
      const { user, groceries } = await setup();
      await service.create(user.id, { categoryId: groceries.id, amount: 500, period: 'monthly' });

      await expect(
        service.create(user.id, { categoryId: groceries.id, amount: 300, period: 'monthly' }),
      ).rejects.toThrow('A budget already exists');
      await expect(
        service.create(user.id, { categoryId: groceries.id, amount: 300, period: 'weekly' }),
      ).resolves.toBeDefined();
    });

    it('only attaches a household the caller belongs to', async () => {
      const { user } = await setup();
      const stranger = await make.user();
      const [household] = await t.db
        .insert(schema.households)
        .values({ name: 'Theirs', ownerId: stranger.id })
        .returning();

      await expect(
        service.create(user.id, {
          budgetType: 'overall',
          amount: 100,
          period: 'monthly',
          householdId: household!.id,
        }),
      ).rejects.toThrow('Household not found');
    });

    it.each([
      [{ amount: 0, period: 'monthly' }, 'positive number'],
      [{ amount: 10, period: 'daily' }, 'Invalid period'],
      [{ amount: 10, period: 'monthly' }, 'categoryId is required'],
      [
        { amount: 10, period: 'monthly', budgetType: 'nope', categoryId: 'x' },
        'Invalid budget type',
      ],
    ])('rejects invalid input %j', async (input, message) => {
      const { user } = await setup();
      await expect(service.create(user.id, input)).rejects.toThrow(message);
    });
  });

  describe('findById / update / remove', () => {
    it("never exposes or changes another user's budget", async () => {
      const { user, groceries } = await setup();
      const other = await make.user();
      const budget = await service.create(user.id, {
        categoryId: groceries.id,
        amount: 500,
        period: 'monthly',
      });

      await expect(service.findById(other.id, budget.id)).rejects.toThrow('Budget not found');
      await expect(service.update(other.id, budget.id, { amount: 1 })).rejects.toThrow(
        'Budget not found',
      );
      await expect(service.remove(other.id, budget.id)).rejects.toThrow('Budget not found');
      expect((await service.findById(user.id, budget.id)).amount).toBe('500.0000');
    });

    it('updates only the supplied fields and deletes on remove', async () => {
      const { user, groceries } = await setup();
      const budget = await service.create(user.id, {
        categoryId: groceries.id,
        amount: 500,
        period: 'monthly',
        name: 'Food',
      });

      const updated = await service.update(user.id, budget.id, { amount: 650, rollover: true });
      expect(updated).toMatchObject({ amount: '650.0000', rollover: true, name: 'Food' });

      await service.remove(user.id, budget.id);
      await expect(service.findById(user.id, budget.id)).rejects.toThrow('Budget not found');
    });
  });

  describe('findAll', () => {
    it('computes spent from non-pending positive transactions in the period, children included', async () => {
      const { user, groceries, period, spend } = await setup();
      const produce = await make.category(user.id, { name: 'Produce', parentId: groceries.id });
      await service.create(user.id, { categoryId: groceries.id, amount: 400, period: 'monthly' });

      await spend(100);
      await spend(50, { categoryId: produce.id });
      await spend(-30); // refund is not spending
      await spend(999, { pending: true });
      await spend(999, { date: '2020-01-01' });
      await spend(999, { date: '2099-01-01' });

      const [row] = await service.findAll(user.id);

      expect(row).toMatchObject({
        name: 'Groceries',
        categoryName: 'Groceries',
        amount: 400,
        spent: 150,
        remaining: 250,
        percentUsed: 37.5,
        effectiveBudget: 400,
        periodStart: period.start,
        periodEnd: period.end,
        alertThresholds: [50, 75, 90, 100, 110],
      });
    });

    it('counts every category for an overall budget and ignores other users', async () => {
      const { user, spend, account } = await setup();
      const other = await make.user();
      const otherAccount = await make.account(other.id);
      await service.create(user.id, { budgetType: 'overall', amount: 1000, period: 'monthly' });
      await spend(40);
      await make.transaction(user.id, account.id, { amount: 60, date: '2026-11-02' });
      await make.transaction(other.id, otherAccount.id, { amount: 500, date: '2026-11-02' });

      const [row] = await service.findAll(user.id);

      expect(row).toMatchObject({ name: 'Overall Spending', spent: 100 });
    });

    it('hides inactive budgets unless asked and falls back to default thresholds on bad JSON', async () => {
      const { user, groceries } = await setup();
      const budget = await service.create(user.id, {
        categoryId: groceries.id,
        amount: 100,
        period: 'monthly',
      });
      await t.db
        .update(schema.budgets)
        .set({ alertThresholds: 'not-json', isActive: false })
        .where(eq(schema.budgets.id, budget.id));

      expect(await service.findAll(user.id)).toEqual([]);
      const [row] = await service.findAll(user.id, { includeInactive: true });
      expect(row?.alertThresholds).toEqual([50, 75, 90, 100, 110]);
    });
  });

  describe('getSummary', () => {
    it('totals effective budgets, spending and over-budget counts', async () => {
      const { user, groceries, spend } = await setup();
      const dining = await make.category(user.id, { name: 'Dining' });
      await service.create(user.id, { categoryId: groceries.id, amount: 500, period: 'monthly' });
      await service.create(user.id, { categoryId: dining.id, amount: 100, period: 'monthly' });
      await spend(200);
      await spend(150, { categoryId: dining.id });

      const summary = await service.getSummary(user.id);

      expect(summary).toMatchObject({
        totalBudgeted: 600,
        totalSpent: 350,
        totalRemaining: 250,
        percentUsed: 58.33,
        budgetCount: 2,
        overBudgetCount: 1,
      });
    });
  });

  describe('processRollovers', () => {
    async function rolloverBudget(rolloverCap?: number) {
      const ctx = await setup();
      const budget = await service.create(ctx.user.id, {
        categoryId: ctx.groceries.id,
        amount: 500,
        period: 'monthly',
        rollover: true,
        rolloverCap,
      });
      const previous = service.getPreviousPeriodDates('monthly', NOW);
      await ctx.spend(380, { date: previous.start });
      return { ...ctx, budget };
    }

    it('carries unspent money into the current period', async () => {
      const { user, budget, period } = await rolloverBudget();

      const results = await service.processRollovers(user.id);

      expect(results).toEqual([
        {
          budgetId: budget.id,
          previousPeriodSpent: 380,
          rolloverAmount: 120,
          newEffectiveBudget: 620,
        },
      ]);
      const [stored] = await t.db
        .select()
        .from(schema.budgetPeriods)
        .where(eq(schema.budgetPeriods.budgetId, budget.id));
      expect(stored).toMatchObject({ startDate: period.start, rolloverAmount: '120.0000' });
    });

    it('caps the carry-over at rolloverCap', async () => {
      const { user } = await rolloverBudget(50);
      const [result] = await service.processRollovers(user.id);
      expect(result?.rolloverAmount).toBe(50);
    });

    it('never carries a deficit larger than the budget itself', async () => {
      const { user, spend } = await rolloverBudget();
      await spend(5000, { date: service.getPreviousPeriodDates('monthly', NOW).start });
      const [result] = await service.processRollovers(user.id);
      expect(result?.rolloverAmount).toBe(-500);
    });

    it('updates the existing period row instead of adding another', async () => {
      const { user, budget } = await rolloverBudget();

      await service.processRollovers(user.id);
      await service.processRollovers(user.id);

      const rows = await t.db
        .select()
        .from(schema.budgetPeriods)
        .where(eq(schema.budgetPeriods.budgetId, budget.id));
      expect(rows).toHaveLength(1);
    });
  });

  describe('getActiveAlerts', () => {
    it('records each crossed threshold once per period', async () => {
      const { user, groceries, spend } = await setup();
      await service.create(user.id, {
        categoryId: groceries.id,
        amount: 100,
        period: 'monthly',
        alertThresholds: [50, 75, 90, 100],
      });
      await spend(92);

      const first = await service.getActiveAlerts(user.id);
      expect(first.map((a) => [a.thresholdPercent, a.severity, a.budgetName])).toEqual([
        [50, 'info', 'Groceries'],
        [75, 'warning', 'Groceries'],
        [90, 'danger', 'Groceries'],
      ]);
      expect(first[0]).toMatchObject({ actualPercent: 92, spent: 92, budgetAmount: 100 });

      expect(await service.getActiveAlerts(user.id)).toEqual([]);
      await spend(10);
      expect((await service.getActiveAlerts(user.id)).map((a) => a.thresholdPercent)).toEqual([
        100,
      ]);
    });

    it('reports nothing when no threshold is crossed', async () => {
      const { user, groceries, spend } = await setup();
      await service.create(user.id, { categoryId: groceries.id, amount: 100, period: 'monthly' });
      await spend(49);
      expect(await service.getActiveAlerts(user.id)).toEqual([]);
    });
  });

  describe('forecastEndOfPeriod', () => {
    it('classifies budgets and never reports a negative daily allowance', async () => {
      const { user, groceries, spend } = await setup();
      const dining = await make.category(user.id, { name: 'Dining' });
      await service.create(user.id, { categoryId: groceries.id, amount: 1000, period: 'monthly' });
      await service.create(user.id, { categoryId: dining.id, amount: 100, period: 'monthly' });
      await spend(10);
      await spend(150, { categoryId: dining.id });

      const forecast = await service.forecastEndOfPeriod(user.id);
      const byName = Object.fromEntries(forecast.map((f) => [f.budgetName, f]));

      expect(byName.Groceries).toMatchObject({ status: 'on_track', currentSpent: 10 });
      expect(byName.Groceries!.dailyAllowance).toBeGreaterThan(0);
      expect(byName.Dining).toMatchObject({ status: 'over_budget', dailyAllowance: 0 });
    });
  });

  describe('findHouseholdBudgets', () => {
    it('returns [] when the household has no members', async () => {
      const { user } = await setup();
      const [household] = await t.db
        .insert(schema.households)
        .values({ name: 'Empty', ownerId: user.id })
        .returning();
      expect(await service.findHouseholdBudgets(household!.id)).toEqual([]);
    });

    it("sums every member's spending against the shared budget", async () => {
      const alice = await make.user();
      const bob = await make.user();
      const [household] = await t.db
        .insert(schema.households)
        .values({ name: 'Home', ownerId: alice.id })
        .returning();
      await t.db.insert(schema.householdMembers).values([
        { householdId: household!.id, userId: alice.id, role: 'owner' },
        { householdId: household!.id, userId: bob.id },
      ]);
      const food = await make.category(null, { name: 'Food' });
      await service.create(alice.id, {
        categoryId: food.id,
        amount: 400,
        period: 'monthly',
        householdId: household!.id,
      });
      for (const [member, amount] of [
        [alice, 150],
        [bob, 50],
      ] as const) {
        const account = await make.account(member.id);
        await make.transaction(member.id, account.id, {
          amount,
          categoryId: food.id,
          date: '2026-11-03',
        });
      }

      const [row] = await service.findHouseholdBudgets(household!.id);

      expect(row).toMatchObject({ name: 'Food', spent: 200, remaining: 200, percentUsed: 50 });
    });
  });
});
