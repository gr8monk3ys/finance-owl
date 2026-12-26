import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { load } from './+page.server';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const loadDashboard = () => load({ locals: { accessToken: 'access-token' } } as never) as any;

describe('dashboard page server', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-03-17T12:00:00Z'), toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    global.fetch = originalFetch;
  });

  it('loads each card from its live route', async () => {
    const month = '/transactions?startDate=2026-03-01&endDate=2026-03-17&minAmount=0&limit=100';
    const netWorth = { assets: 5000, liabilities: 1200, netWorth: 3800, accountCount: 3 };
    const byPath: Record<string, unknown> = {
      '/accounts/net-worth': netWorth,
      '/budgets/summary': { totalRemaining: 250 },
      '/budgets': [{ id: 'b1' }],
      '/subscriptions/upcoming?days=30': [{ name: 'Rent' }],
      '/savings-goals': [{ id: 'g1' }],
      '/accounts': [{ id: 'a1' }],
      '/transactions?limit=7': { data: [{ id: 't1' }], meta: { totalPages: 1 } },
      [`${month}&page=1`]: { data: [{ amount: 100 }, { amount: 20.5 }], meta: { totalPages: 2 } },
      [`${month}&page=2`]: { data: [{ amount: 4.5 }], meta: { totalPages: 2 } },
    };
    global.fetch = vi.fn(async (url: string) => {
      const body = byPath[url.split('/api')[1] ?? ''];
      return body ? jsonResponse(body) : jsonResponse({ message: 'Not Found' }, 404);
    }) as unknown as typeof fetch;

    expect(await loadDashboard()).toEqual({
      netWorth,
      budgetSummary: { totalRemaining: 250 },
      budgets: [{ id: 'b1' }],
      upcomingBills: [{ name: 'Rent' }],
      savingsGoals: [{ id: 'g1' }],
      accounts: [{ id: 'a1' }],
      recentTransactions: [{ id: 't1' }],
      monthSpending: 125,
    });
    expect(global.fetch).toHaveBeenCalledTimes(Object.keys(byPath).length);
  });

  it('keeps the other cards when one request fails', async () => {
    global.fetch = vi.fn(async (url: string) =>
      url.endsWith('/accounts')
        ? jsonResponse([{ id: 'a1' }])
        : jsonResponse({ message: 'Bad Request' }, 400),
    ) as unknown as typeof fetch;

    expect(await loadDashboard()).toEqual({
      netWorth: { assets: 0, liabilities: 0, netWorth: 0, accountCount: 0 },
      budgetSummary: null,
      budgets: [],
      upcomingBills: [],
      savingsGoals: [],
      accounts: [{ id: 'a1' }],
      recentTransactions: [],
      monthSpending: null,
    });
  });
});
