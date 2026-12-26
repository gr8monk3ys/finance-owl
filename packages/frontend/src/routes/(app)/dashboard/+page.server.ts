import type { PageServerLoad } from './$types';
import { api } from '#lib/server/api.ts';

/** Money out since the 1st: like the backend's budgets, only positive amounts count as spending. */
async function monthlySpending(accessToken: string | null | undefined): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const query = `startDate=${today.slice(0, 8)}01&endDate=${today}&minAmount=0&limit=100`;

  let total = 0;
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const { data, meta } = await api(`/transactions?${query}&page=${page}`, { accessToken });
    for (const { amount } of data) total += amount;
    totalPages = meta.totalPages;
  }
  return total;
}

export const load: PageServerLoad = async ({ locals }) => {
  const { accessToken } = locals;

  // Each card stands alone, so one failing request leaves only its own card empty.
  const [
    netWorth,
    budgetSummary,
    budgets,
    upcomingBills,
    savingsGoals,
    accounts,
    recentTransactions,
    monthSpending,
  ] = await Promise.all([
    api('/accounts/net-worth', { accessToken }).catch(() => ({
      assets: 0,
      liabilities: 0,
      netWorth: 0,
      accountCount: 0,
    })),
    api('/budgets/summary', { accessToken }).catch(() => null),
    api('/budgets', { accessToken }).catch(() => []),
    api('/subscriptions/upcoming?days=30', { accessToken }).catch(() => []),
    api('/savings-goals', { accessToken }).catch(() => []),
    api('/accounts', { accessToken }).catch(() => []),
    api('/transactions?limit=7', { accessToken })
      .then((page) => page?.data ?? [])
      .catch(() => []),
    monthlySpending(accessToken).catch(() => null),
  ]);

  return {
    netWorth,
    budgetSummary,
    budgets,
    upcomingBills,
    savingsGoals,
    accounts,
    recentTransactions,
    monthSpending,
  };
};
