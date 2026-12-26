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
    await db
      .insert(schema.transactions)
      .values({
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

  it('carries the capped surplus of the last period into this one, once', async () => {
    const { id } = await service.create('alice', {
      categoryId: 'food',
      amount: 600,
      period: 'monthly',
      rollover: true,
      rolloverCap: 150,
    });
    await spend(400, '2026-10-10');

    await service.processRollovers('alice');
    await service.processRollovers('alice');

    const periods = await db.select().from(schema.budgetPeriods);
    expect(periods).toHaveLength(1);
    expect(periods[0]).toMatchObject({
      budgetId: id,
      startDate: '2026-11-01',
      rolloverAmount: 150,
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
