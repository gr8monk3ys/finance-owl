import { afterEach, describe, expect, it, vi } from 'vitest';
import { load } from './+page.server';

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('dashboard page server', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('loads only routes the backend has and keeps optional fallbacks', async () => {
    const mockApi = vi
      .fn()
      .mockResolvedValueOnce(
        json({ assets: 5000, liabilities: 1200, netWorth: 3800, accountCount: 3 }),
      )
      .mockResolvedValueOnce(new Response('no summary', { status: 400 }))
      .mockResolvedValueOnce(new Response('no budgets', { status: 400 }))
      .mockResolvedValueOnce(new Response('no bills', { status: 400 }))
      .mockResolvedValueOnce(new Response('no goals', { status: 400 }))
      .mockResolvedValueOnce(new Response('no accounts', { status: 400 }))
      .mockResolvedValueOnce(json({ data: [{ id: 'txn_1', name: 'Coffee', amount: 4.5 }] }));
    global.fetch = mockApi as typeof fetch;

    const data = (await load({
      locals: { accessToken: 'access-token' },
    } as never)) as any;

    expect(data.netWorth.netWorth).toBe(3800);
    expect(data.budgetSummary).toBeNull();
    expect(data.budgets).toEqual([]);
    expect(data.recentTransactions).toEqual([{ id: 'txn_1', name: 'Coffee', amount: 4.5 }]);
    expect(mockApi).toHaveBeenCalledTimes(7);
    const paths = mockApi.mock.calls.map(([url]) => new URL(String(url)).pathname);
    expect(paths.some((p) => /\/(analytics|credit|dashboard)\b/.test(p))).toBe(false);
  });

  it('returns the empty dashboard shell when core requests fail', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('dashboard offline')) as typeof fetch;

    const data = (await load({
      locals: { accessToken: 'access-token' },
    } as never)) as any;

    expect(data.recentTransactions).toEqual([]);
    expect(data.netWorth).toEqual({ assets: 0, liabilities: 0, netWorth: 0, accountCount: 0 });
    expect(data.budgets).toEqual([]);
  });
});
