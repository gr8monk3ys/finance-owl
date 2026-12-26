<script lang="ts">
  import { formatPercent } from '#lib/utils/format.ts';
  import { Button, Modal } from '#lib/components/ui/index.ts';
  import {
    DEFAULT_WIDGETS,
    WIDGET_META,
    restoreLayout,
    type Widget,
    type WidgetType,
  } from '#lib/utils/dashboard-layout.ts';
  import { onMount } from 'svelte';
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

  const LAYOUT_KEY = 'fo_dashboard_layout';

  let widgets = $state<Widget[]>(DEFAULT_WIDGETS);
  const visibleWidgets = $derived(widgets.filter((w) => w.visible));

  onMount(() => {
    widgets = restoreLayout(localStorage.getItem(LAYOUT_KEY));
  });

  let showCustomize = $state(false);

  // Editing copy, so Cancel leaves the dashboard as it was.
  let editWidgets = $state<Widget[]>([]);

  function openCustomize() {
    editWidgets = widgets.map((w) => ({ ...w }));
    showCustomize = true;
  }

  function closeCustomize() {
    showCustomize = false;
  }

  function toggleWidget(type: WidgetType) {
    editWidgets = editWidgets.map((w) => (w.type === type ? { ...w, visible: !w.visible } : w));
  }

  function moveWidget(index: number, offset: -1 | 1) {
    const updated = [...editWidgets];
    updated.splice(index + offset, 0, ...updated.splice(index, 1));
    editWidgets = updated;
  }

  function saveLayout() {
    widgets = editWidgets;
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(widgets));
    showCustomize = false;
  }

  function resetLayout() {
    editWidgets = DEFAULT_WIDGETS.map((w) => ({ ...w }));
  }

  const hasData = $derived(data.netWorth.accountCount > 0 || data.recentTransactions.length > 0);
</script>

<svelte:head>
  <title>Dashboard - Finance Owl</title>
  <meta
    name="description"
    content="Track net worth, monthly spending, budgets, upcoming bills, and recent financial activity from the Finance Owl dashboard."
  />
</svelte:head>

<div class="page-enter space-y-8">
  <!-- Header -->
  <div class="flex items-center justify-between">
    <div>
      <h2 class="text-3xl font-bold tracking-tight text-white">Dashboard</h2>
      <p class="mt-1 text-sm text-surface-400">Your financial overview at a glance</p>
    </div>
    <Button variant="ghost" size="sm" onclick={openCustomize}>
      <svg
        aria-hidden="true"
        class="mr-1.5 h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75"
        />
      </svg>
      Customize
    </Button>
  </div>

  <!-- Summary cards strip -->
  <div class="stagger-children grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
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

    <!-- Monthly Spending - blue gradient -->
    <div
      class="relative overflow-hidden rounded-xl border border-blue-800/30 bg-gradient-to-br from-blue-950/80 via-surface-800 to-surface-800 p-6 shadow-md"
    >
      <div class="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-blue-500/5 blur-xl"></div>
      <div class="relative">
        <div class="flex items-center gap-2">
          <div class="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/15">
            <svg
              aria-hidden="true"
              class="h-3.5 w-3.5 text-blue-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              stroke-width="2"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z"
              />
            </svg>
          </div>
          <p class="text-sm font-medium text-blue-300/80">Monthly Spending</p>
        </div>
        <p class="count-up mt-2 text-2xl font-bold text-white">
          {data.monthSpending === null ? '--' : fmt(data.monthSpending)}
        </p>
        <p class="mt-1 text-xs text-surface-400">This month</p>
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
      {#each visibleWidgets as widget (widget.type)}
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
      {:else}
        <p class="text-sm text-surface-400 sm:col-span-2 lg:col-span-3">
          All widgets are hidden. Use Customize to turn some back on.
        </p>
      {/each}
    </div>
  {/if}
</div>

<!-- Customize Modal -->
<Modal open={showCustomize} onclose={closeCustomize} title="Customize Dashboard">
  <div class="space-y-4">
    <p class="text-sm text-surface-400">
      Toggle widgets on or off, and reorder them using the arrow buttons. Your layout is saved in
      this browser.
    </p>

    <div class="max-h-96 divide-y divide-surface-700/50 overflow-y-auto">
      {#each editWidgets as widget, i (widget.type)}
        <div
          class="flex items-center gap-3 py-3 transition-colors hover:bg-surface-750/50 px-2 -mx-2 rounded-lg"
        >
          <!-- Toggle -->
          <button
            type="button"
            class="relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 hover:brightness-110 {widget.visible
              ? 'bg-primary-600'
              : 'bg-surface-600'}"
            onclick={() => toggleWidget(widget.type)}
            aria-label="Toggle {WIDGET_META[widget.type].label}"
          >
            <span
              class="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 {widget.visible
                ? 'translate-x-4'
                : 'translate-x-0'}"
            ></span>
          </button>

          <!-- Widget info -->
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-white">
              {WIDGET_META[widget.type].label}
            </p>
            <p class="text-xs text-surface-400">
              {WIDGET_META[widget.type].description}
            </p>
          </div>

          <!-- Reorder buttons -->
          <div class="flex flex-col gap-0.5">
            <button
              type="button"
              class="rounded p-0.5 text-surface-400 hover:bg-surface-700 hover:text-white disabled:opacity-30 transition-colors"
              disabled={i === 0}
              onclick={() => moveWidget(i, -1)}
              aria-label="Move up"
            >
              <svg
                aria-hidden="true"
                class="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                stroke-width="2"
              >
                <path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7" />
              </svg>
            </button>
            <button
              type="button"
              class="rounded p-0.5 text-surface-400 hover:bg-surface-700 hover:text-white disabled:opacity-30 transition-colors"
              disabled={i === editWidgets.length - 1}
              onclick={() => moveWidget(i, 1)}
              aria-label="Move down"
            >
              <svg
                aria-hidden="true"
                class="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                stroke-width="2"
              >
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>
        </div>
      {/each}
    </div>

    <!-- Action buttons -->
    <div class="flex items-center justify-between border-t border-surface-700 pt-4">
      <Button variant="ghost" size="sm" onclick={resetLayout}>Reset to Default</Button>
      <div class="flex gap-2">
        <Button variant="secondary" size="sm" onclick={closeCustomize}>Cancel</Button>
        <Button variant="primary" size="sm" onclick={saveLayout}>Save Layout</Button>
      </div>
    </div>
  </div>
</Modal>
