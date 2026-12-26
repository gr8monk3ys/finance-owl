import * as path from 'node:path';
import { fromPartial } from '@total-typescript/shoehorn';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CacheService } from '../../common/cache/cache.service';
import * as schema from '../../database/schema';
import { BudgetsService } from './budgets.service';

/** The queries behind BudgetsService, against a real Postgres. The arithmetic is budget-progress.spec.ts. */
describe('Budgets queries', () => {
  const pool = new Pool({
    connectionString:
      process.env.TEST_DATABASE_URL ||
      'postgresql://postgres:postgres@localhost:5432/finance_owl_test',
  });
  const db = drizzle(pool, { schema });
  const cache = fromPartial<CacheService>({
    del: () => Promise.resolve(undefined),
    delPattern: () => Promise.resolve(0),
  });
  const service = new BudgetsService(db, cache);

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: path.resolve(__dirname, '../../../drizzle') });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date('2026-11-15T12:00:00Z'), toFake: ['Date'] });
    await pool.query('TRUNCATE users CASCADE');
    await db.insert(schema.users).values(
      ['alice', 'bob'].map((id) => ({
        id,
        email: `${id}@example.com`,
        name: id,
        passwordHash: 'x',
      })),
    );
    await db.insert(schema.accounts).values(
      ['alice', 'bob'].map((id) => ({
        id: `${id}-checking`,
        userId: id,
        name: 'Checking',
        type: 'checking',
      })),
    );
    await db.insert(schema.categories).values([
      { id: 'food', userId: 'alice', name: 'Food' },
      { id: 'coffee', userId: 'alice', name: 'Coffee', parentId: 'food' },
      { id: 'rent', userId: 'alice', name: 'Rent' },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await pool.end();
  });

  async function spend(
    amount: number,
    date: string,
    { userId = 'alice', categoryId = 'food', pending = false } = {},
  ) {
    await db.insert(schema.transactions).values({
      userId,
      accountId: `${userId}-checking`,
      categoryId,
      name: 'x',
      amount,
      date,
      pending,
    });
  }

  it("counts this period's posted spending in the category and its children only", async () => {
    await service.create('alice', { categoryId: 'food', amount: 600, period: 'monthly' });
    await spend(100.25, '2026-11-01');
    await spend(20, '2026-11-14', { categoryId: 'coffee' });
    // None of these count.
    await spend(1000, '2026-11-03', { categoryId: 'rent' });
    await spend(50, '2026-10-31');
    await spend(70, '2026-11-05', { pending: true });
    await spend(-30, '2026-11-06'); // a refund is not spending
    await spend(500, '2026-11-07', { userId: 'bob' });

    const [budget] = await service.findAll('alice');

    expect(budget).toMatchObject({ amount: 600, spent: 120.25, remaining: 479.75 });
    expect(await service.getSummary('alice')).toMatchObject({ totalSpent: 120.25, budgetCount: 1 });
    expect(await service.findAll('bob')).toEqual([]);
  });

  describe('rollover', () => {
    const rollover = { categoryId: 'food', amount: 600, period: 'monthly', rollover: true };

    /** Creates the budget on `date`, then comes back to 15 November. */
    async function createOn(date: string, rolloverCap?: number) {
      vi.setSystemTime(new Date(`${date}T12:00:00Z`));
      const budget = await service.create('alice', { ...rollover, rolloverCap });
      await db.update(schema.budgets).set({ createdAt: new Date() });
      vi.setSystemTime(new Date('2026-11-15T12:00:00Z'));
      return budget;
    }

    it("adds last period's capped surplus to this one, however often it runs", async () => {
      await createOn('2026-09-20', 150);
      await spend(400, '2026-10-10');

      await service.processAllRollovers();
      await service.processAllRollovers();

      const [budget] = await service.findAll('alice');
      expect(budget).toMatchObject({ rolloverAmount: 150, effectiveBudget: 750 });
      // One record, for November: October's spending must not be written into it.
      expect(await db.select().from(schema.budgetPeriods)).toMatchObject([
        { startDate: '2026-11-01', rolloverAmount: 150, spentAmount: 0 },
      ]);
    });

    it('does not carry it on into the period after', async () => {
      await createOn('2026-09-20');
      await spend(400, '2026-10-10');
      await service.processAllRollovers();

      vi.setSystemTime(new Date('2026-12-02T12:00:00Z'));

      expect((await service.findAll('alice'))[0]?.rolloverAmount).toBe(0);
    });

    it('gives a budget created this period nothing from before it existed', async () => {
      await createOn('2026-11-03');

      await service.processAllRollovers();

      expect((await service.findAll('alice'))[0]?.rolloverAmount).toBe(0);
    });
  });

  it('records each crossed alert threshold once per period', async () => {
    await service.create('alice', { categoryId: 'food', amount: 100, period: 'monthly' });
    await spend(80, '2026-11-02');

    const thresholds = async () =>
      (await service.getActiveAlerts('alice')).map((alert) => alert.thresholdPercent);

    expect(await thresholds()).toEqual([50, 75]);
    expect(await thresholds()).toEqual([]);
  });
});
