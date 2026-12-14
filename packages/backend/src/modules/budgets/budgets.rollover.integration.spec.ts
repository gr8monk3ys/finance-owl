import { fromAny } from '@total-typescript/shoehorn';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { BudgetsService } from './budgets.service';

const MID = (month: number) => new Date(Date.UTC(2026, month, 15, 12));

describe('budget rollover across periods, against Postgres', () => {
  let t: TestDatabase;
  let service: BudgetsService;
  let make: ReturnType<typeof fixtures>;

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new BudgetsService(
      t.db,
      fromAny({ delPattern: vi.fn().mockResolvedValue(undefined) }),
    );
  });
  afterAll(() => t.close());
  afterEach(() => vi.useRealTimers());

  const travelTo = (month: number) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MID(month));
  };

  async function setup(rolloverCap?: number) {
    const user = await make.user();
    const account = await make.account(user.id);
    const groceries = await make.category(user.id, { name: 'Groceries' });
    await service.create(user.id, {
      categoryId: groceries.id,
      amount: 500,
      period: 'monthly',
      rollover: true,
      rolloverCap,
    });
    const spendIn = (month: number, amount: number) =>
      make.transaction(user.id, account.id, {
        amount,
        categoryId: groceries.id,
        date: service.getPeriodDates('monthly', MID(month)).start,
      });
    const budgetInMonth = async (month: number, processFirst = true) => {
      travelTo(month);
      if (processFirst) await service.processRollovers(user.id);
      const [row] = await service.findAll(user.id);
      return row!;
    };
    return { user, spendIn, budgetInMonth };
  }

  it('shows last period underspend as extra budget in the period it was carried into', async () => {
    const { spendIn, budgetInMonth } = await setup();
    await spendIn(8, 380); // September: 120 under budget
    await spendIn(9, 550); // October: 50 over budget

    const october = await budgetInMonth(9);
    expect(october).toMatchObject({ rolloverAmount: 120, remaining: 620 - 550 });

    const november = await budgetInMonth(10);
    expect(november).toMatchObject({ rolloverAmount: -50, remaining: 450 });
  });

  it('does not reuse an older period carry-over when the current period was not processed', async () => {
    const { spendIn, budgetInMonth } = await setup();
    await spendIn(8, 380);
    expect((await budgetInMonth(9)).rolloverAmount).toBe(120);

    expect((await budgetInMonth(10, false)).rolloverAmount).toBe(0);
  });

  it('shows the documented carry-over for any sequence of period spends', async () => {
    let seed = 20261213;
    const random = (max: number) => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed % (max + 1);
    };

    for (let run = 0; run < 12; run++) {
      const cap = run % 3 === 0 ? 60 : undefined;
      const { spendIn, budgetInMonth } = await setup(cap);
      const spends = Array.from({ length: 5 }, () => random(900));
      for (const [i, amount] of spends.entries()) await spendIn(i, amount);

      for (let month = 1; month < spends.length; month++) {
        let expected = 500 - spends[month - 1]!;
        if (cap !== undefined) expected = Math.min(expected, cap);
        expected = Math.max(expected, -500);

        const row = await budgetInMonth(month);
        expect(row.rolloverAmount, `run ${run}, month ${month}, spends ${spends}`).toBe(expected);
        expect(row.effectiveBudget).toBe(500 + expected);
      }
    }
  });
});
