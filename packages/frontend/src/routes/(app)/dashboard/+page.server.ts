import type { PageServerLoad } from './$types';
import { api } from '#lib/server/api.ts';

export const load: PageServerLoad = async ({ locals }) => {
  try {
    const [netWorth, budgetSummary, budgets, upcomingBills, savingsGoals, accounts, recent] =
      await Promise.all([
        api('/accounts/net-worth', { accessToken: locals.accessToken }),
        api('/budgets/summary', { accessToken: locals.accessToken }).catch(() => null),
        api('/budgets', { accessToken: locals.accessToken }).catch(() => []),
        api('/subscriptions/upcoming?days=30', { accessToken: locals.accessToken }).catch(() => []),
        api('/savings-goals', { accessToken: locals.accessToken }).catch(() => []),
        api('/accounts', { accessToken: locals.accessToken }).catch(() => []),
        api('/transactions?limit=7', { accessToken: locals.accessToken })
          .then((page) => page?.data ?? [])
          .catch(() => []),
      ]);

    return {
      netWorth,
      budgetSummary,
      budgets,
      upcomingBills,
      savingsGoals,
      accounts,
      recentTransactions: recent,
    };
  } catch {
    return {
      netWorth: { assets: 0, liabilities: 0, netWorth: 0, accountCount: 0 },
      budgetSummary: null,
      budgets: [],
      upcomingBills: [],
      savingsGoals: [],
      accounts: [],
      recentTransactions: [],
    };
  }
};
