import type { PageServerLoad, Actions } from './$types';
import { api } from '#lib/server/api.ts';

export const load: PageServerLoad = async ({ locals }) => {
  try {
    const [
      dashboard,
      netWorth,
      netWorthHistory,
      monthlyTrend,
      budgetSummary,
      budgets,
      upcomingBills,
      savingsGoals,
      accounts,
      creditScore,
      widgetLayout,
      safeToSpend,
      recentTransactions,
    ] = await Promise.all([
      api('/analytics/dashboard', { accessToken: locals.accessToken }).catch(() => ({
        currentMonthSpending: 0,
        lastMonthSpending: 0,
        spendingChange: 0,
        categoryBreakdown: [],
        topMerchants: [],
        recentTransactions: [],
      })),
      api('/accounts/net-worth', { accessToken: locals.accessToken }),
      api('/analytics/net-worth/history?days=90', { accessToken: locals.accessToken }).catch(
        () => [],
      ),
      api('/analytics/spending/trend?months=6', { accessToken: locals.accessToken }).catch(
        () => [],
      ),
      api('/budgets/summary', { accessToken: locals.accessToken }).catch(() => null),
      api('/budgets', { accessToken: locals.accessToken }).catch(() => []),
      api('/subscriptions/upcoming?days=30', { accessToken: locals.accessToken }).catch(() => []),
      api('/savings-goals', { accessToken: locals.accessToken }).catch(() => []),
      api('/accounts', { accessToken: locals.accessToken }).catch(() => []),
      api('/credit/score', { accessToken: locals.accessToken }).catch(() => null),
      api('/dashboard/layout', { accessToken: locals.accessToken }).catch(() => null),
      api('/analytics/safe-to-spend', { accessToken: locals.accessToken }).catch(() => null),
      // `/analytics/dashboard` no longer exists (#197), so recent activity comes
      // straight from the live transactions list (newest first).
      api('/transactions?limit=7', { accessToken: locals.accessToken })
        .then((page) => page?.data ?? [])
        .catch(() => []),
    ]);

    return {
      dashboard,
      netWorth,
      netWorthHistory,
      monthlyTrend,
      budgetSummary,
      budgets,
      upcomingBills,
      savingsGoals,
      accounts,
      creditScore,
      widgetLayout,
      safeToSpend,
      recentTransactions,
    };
  } catch {
    return {
      dashboard: {
        currentMonthSpending: 0,
        lastMonthSpending: 0,
        spendingChange: 0,
        categoryBreakdown: [],
        topMerchants: [],
        recentTransactions: [],
      },
      netWorth: { assets: 0, liabilities: 0, netWorth: 0, accountCount: 0 },
      netWorthHistory: [],
      monthlyTrend: [],
      budgetSummary: null,
      budgets: [],
      upcomingBills: [],
      savingsGoals: [],
      accounts: [],
      creditScore: null,
      widgetLayout: null,
      safeToSpend: null,
      recentTransactions: [],
    };
  }
};

export const actions = {
  saveLayout: async ({ request, locals }) => {
    const formData = await request.formData();
    const widgets = formData.get('widgets');

    if (!widgets || typeof widgets !== 'string') {
      return { success: false, error: 'Invalid layout data' };
    }

    try {
      await api('/dashboard/layout', {
        method: 'PUT',
        body: { widgets: JSON.parse(widgets) },
        accessToken: locals.accessToken,
      });
      return { success: true };
    } catch {
      return { success: false, error: 'Failed to save layout' };
    }
  },

  resetLayout: async ({ locals }) => {
    try {
      const layout = await api('/dashboard/layout/reset', {
        method: 'POST',
        accessToken: locals.accessToken,
      });
      return { success: true, layout };
    } catch {
      return { success: false, error: 'Failed to reset layout' };
    }
  },
} satisfies Actions;
