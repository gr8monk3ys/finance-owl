<script lang="ts">
  import { formatPercent } from '#lib/utils/format.ts';
  import NetWorthWidget from '#lib/components/dashboard/NetWorthWidget.svelte';
  import BudgetProgressWidget from '#lib/components/dashboard/BudgetProgressWidget.svelte';
  import RecentTransactionsWidget from '#lib/components/dashboard/RecentTransactionsWidget.svelte';
  import AccountBalancesWidget from '#lib/components/dashboard/AccountBalancesWidget.svelte';
  import UpcomingBillsWidget from '#lib/components/dashboard/UpcomingBillsWidget.svelte';
  import SavingsGoalsWidget from '#lib/components/dashboard/SavingsGoalsWidget.svelte';
  import QuickActionsWidget from '#lib/components/dashboard/QuickActionsWidget.svelte';
  import type { PageData } from './$types';
  import { formatCurrency as fmt } from '@finance-owl/shared';

  let { data } = $props<{ data: PageData }>();

  const allWidgets = [
    {
      id: 'net-worth',
      type: 'net-worth',
      position: { x: 0, y: 0, w: 1, h: 1 },
      config: {},
      visible: true,
    },
    {
      id: 'budget-progress',
      type: 'budget-progress',
      position: { x: 1, y: 0, w: 1, h: 1 },
      config: {},
      visible: true,
    },
    {
      id: 'recent-transactions',
      type: 'recent-transactions',
      position: { x: 2, y: 0, w: 1, h: 1 },
      config: {},
      visible: true,
    },
    {
      id: 'account-balances',
      type: 'account-balances',
      position: { x: 0, y: 1, w: 1, h: 1 },
      config: {},
      visible: true,
    },
    {
      id: 'upcoming-bills',
      type: 'upcoming-bills',
      position: { x: 1, y: 1, w: 1, h: 1 },
      config: {},
      visible: true,
    },
    {
      id: 'savings-goals',
      type: 'savings-goals',
      position: { x: 2, y: 1, w: 1, h: 1 },
      config: {},
      visible: true,
    },
    {
      id: 'quick-actions',
      type: 'quick-actions',
      position: { x: 0, y: 2, w: 1, h: 1 },
      config: {},
      visible: true,
    },
  ];

  const visibleWidgets = [...allWidgets].sort((a, b) =>
    a.position.y !== b.position.y ? a.position.y - b.position.y : a.position.x - b.position.x,
  );

  const hasData = $derived(data.netWorth.accountCount > 0 || data.recentTransactions.length > 0);
</script>

<svelte:head>
  <title>Dashboard - Finance Owl</title>
  <meta
    name="description"
    content="Track net worth, budgets, upcoming bills, and recent financial activity from the Finance Owl dashboard."
  />
</svelte:head>

<div class="page-enter space-y-8">
  <!-- Header -->
  <div class="flex items-center justify-between">
    <div>
      <h2 class="text-3xl font-bold tracking-tight text-white">Dashboard</h2>
      <p class="mt-1 text-sm text-surface-400">Your financial overview at a glance</p>
    </div>
  </div>

  <!-- Summary cards strip -->
  <div class="stagger-children grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
    <!-- Net Worth - hero card with emerald gradient -->
    <div
      class="relative overflow-hidden rounded-xl border border-primary-800/40 bg-gradient-to-br from-primary-950 via-surface-800 to-surface-800 p-6 shadow-lg sm:col-span-2"
    >
      <div class="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-primary-500/5 blur-2xl"></div>
      <div class="absolute -bottom-6 -left-6 h-24 w-24 rounded-full bg-primary-400/5 blur-xl"></div>
      <div class="relative">
        <div class="flex items-center gap-2">
          <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-500/15">
            <svg
              aria-hidden="true"
              class="h-4 w-4 text-primary-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              stroke-width="2"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <p class="text-sm font-medium text-primary-300/80">Net Worth</p>
        </div>
        <p
          class="count-up mt-3 text-4xl font-bold tracking-tight {data.netWorth.netWorth >= 0
            ? 'text-white'
            : 'text-red-400'}"
          style={data.netWorth.netWorth >= 0 ? 'text-shadow: 0 0 30px rgba(16, 185, 129, 0.2)' : ''}
        >
          {fmt(data.netWorth.netWorth)}
        </p>
        <div class="mt-2 flex items-center gap-4 text-sm">
          <span class="text-surface-400">
            {data.netWorth.accountCount} account{data.netWorth.accountCount !== 1 ? 's' : ''}
          </span>
          {#if data.netWorth.assets > 0}
            <span class="flex items-center gap-1 text-primary-400">
              <svg aria-hidden="true" class="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                <path
                  fill-rule="evenodd"
                  d="M12 7a1 1 0 10-2 0v5.586l-1.293-1.293a1 1 0 00-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L12 12.586V7z"
                  clip-rule="evenodd"
                  transform="rotate(180 10 10)"
                />
              </svg>
              {fmt(data.netWorth.assets)} assets
            </span>
          {/if}
        </div>
      </div>
    </div>

    <!-- Budget Remaining -->
    <div
      class="relative overflow-hidden rounded-xl border border-surface-700/50 bg-gradient-to-br from-surface-800 to-surface-850 p-6 shadow-md"
    >
      <div class="relative">
        <div class="flex items-center gap-2">
          <div class="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-500/15">
            <svg
              aria-hidden="true"
              class="h-3.5 w-3.5 text-accent-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              stroke-width="2"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
              />
            </svg>
          </div>
          <p class="text-sm font-medium text-surface-300">Budget Remaining</p>
        </div>
        {#if data.budgetSummary}
          <p
            class="count-up mt-2 text-2xl font-bold {data.budgetSummary.totalRemaining >= 0
              ? 'text-primary-400'
              : 'text-rose-400'}"
          >
            {fmt(data.budgetSummary.totalRemaining)}
          </p>
          <div class="mt-2">
            <div class="h-1.5 overflow-hidden rounded-full bg-surface-700">
              <div
                class="progress-fill h-full rounded-full transition-[width]"
                style="width: {Math.min(data.budgetSummary.percentUsed, 100)}%;
									background: {data.budgetSummary.percentUsed >= 100
                  ? 'var(--fo-danger-500)'
                  : data.budgetSummary.percentUsed >= 80
                    ? 'var(--fo-accent-500)'
                    : 'var(--fo-primary-500)'}"
              ></div>
            </div>
            <p class="mt-1 text-xs text-surface-400">
              {formatPercent(data.budgetSummary.percentUsed)} of {fmt(
                data.budgetSummary.totalBudgeted,
              )}
            </p>
          </div>
        {:else}
          <p class="mt-2 text-2xl font-bold text-surface-400">--</p>
          <p class="mt-1 text-xs text-surface-400">
            <a
              href="/budgets"
              class="text-primary-400 hover:text-primary-300 underline decoration-primary-400/30 underline-offset-2"
              >Set up budgets</a
            >
          </p>
        {/if}
      </div>
    </div>
  </div>

  {#if !hasData}
    <!-- Empty state -->
    <div
      class="relative overflow-hidden rounded-2xl border border-surface-700/50 bg-gradient-to-br from-surface-800 to-surface-850 p-1"
    >
      <div
        class="absolute inset-0 bg-gradient-to-br from-primary-500/5 via-transparent to-blue-500/5"
      ></div>
      <div class="relative flex flex-col items-center justify-center rounded-xl py-16 text-center">
        <div class="flex h-20 w-20 items-center justify-center rounded-2xl bg-primary-500/10">
          <svg
            aria-hidden="true"
            class="h-10 w-10 text-primary-400/60"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="1.5"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
            />
          </svg>
        </div>
        <p class="mt-6 text-xl font-semibold text-white">
          Welcome to <span translate="no">Finance Owl</span>
        </p>
        <p class="mt-2 max-w-sm text-sm leading-relaxed text-surface-400">
          Get started by linking your bank accounts. We will automatically track your spending, net
          worth, and budget progress.
        </p>
        <a
          href="/accounts"
          class="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-primary-900/30 transition hover:bg-primary-500 hover:shadow-xl hover:shadow-primary-900/40"
        >
          <svg
            aria-hidden="true"
            class="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="2"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
            />
          </svg>
          Link Your Accounts
        </a>
      </div>
    </div>
  {:else}
    <!-- Widget grid -->
    <div class="stagger-children grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {#each visibleWidgets as widget (widget.id)}
        <div
          class="min-h-[280px] {widget.type === 'net-worth' ? 'sm:col-span-2 lg:col-span-1' : ''}"
        >
          {#if widget.type === 'net-worth'}
            <NetWorthWidget netWorth={data.netWorth} />
          {:else if widget.type === 'budget-progress'}
            <BudgetProgressWidget budgets={data.budgets} />
          {:else if widget.type === 'recent-transactions'}
            <RecentTransactionsWidget transactions={data.recentTransactions} />
          {:else if widget.type === 'account-balances'}
            <AccountBalancesWidget accounts={data.accounts} />
          {:else if widget.type === 'upcoming-bills'}
            <UpcomingBillsWidget bills={data.upcomingBills} />
          {:else if widget.type === 'savings-goals'}
            <SavingsGoalsWidget goals={data.savingsGoals} />
          {:else if widget.type === 'quick-actions'}
            <QuickActionsWidget />
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>
