<script lang="ts">
  import { Card } from '#lib/components/ui/index.ts';
  import { formatCurrency as fmt } from '@finance-owl/shared';

  interface SafeToSpendData {
    totalAvailable: number;
    upcomingBills: number;
    savingsAllocations: number;
    budgetRemaining: number;
    safeToSpend: number;
    daysLeftInMonth: number;
    dailyAllowance: number;
    lastCalculated: string;
  }

  interface Props {
    safeToSpend: SafeToSpendData | null;
  }

  let { safeToSpend }: Props = $props();

  const safeToSpendColor = $derived.by(() => {
    if (!safeToSpend) return 'text-surface-400';
    if (safeToSpend.safeToSpend <= 0) return 'text-red-400';
    if (safeToSpend.dailyAllowance < 20) return 'text-yellow-400';
    return 'text-green-400';
  });
</script>

<Card class="h-full">
  <h3 class="text-sm font-medium text-surface-400">Safe to Spend</h3>

  {#if safeToSpend}
    <!-- Big number -->
    <p class="mt-2 text-3xl font-bold {safeToSpendColor}">
      {fmt(safeToSpend.safeToSpend)}
    </p>

    <!-- Daily allowance -->
    <div class="mt-1 flex items-center gap-2">
      <span class="text-sm text-surface-400">
        {fmt(safeToSpend.dailyAllowance)}/day
      </span>
      <span class="text-xs text-surface-500">
        ({safeToSpend.daysLeftInMonth} day{safeToSpend.daysLeftInMonth !== 1 ? 's' : ''} left)
      </span>
    </div>

    <!-- Breakdown -->
    <div class="mt-3 space-y-1.5 border-t border-surface-700 pt-3">
      <div class="flex items-center justify-between text-xs">
        <span class="text-surface-500">Available cash</span>
        <span class="text-surface-300">{fmt(safeToSpend.totalAvailable)}</span>
      </div>
      {#if safeToSpend.upcomingBills > 0}
        <div class="flex items-center justify-between text-xs">
          <span class="text-surface-500">Upcoming bills</span>
          <span class="text-red-400">-{fmt(safeToSpend.upcomingBills)}</span>
        </div>
      {/if}
      {#if safeToSpend.savingsAllocations > 0}
        <div class="flex items-center justify-between text-xs">
          <span class="text-surface-500">Savings commitments</span>
          <span class="text-yellow-400">-{fmt(safeToSpend.savingsAllocations)}</span>
        </div>
      {/if}
      {#if safeToSpend.budgetRemaining > 0}
        <div class="flex items-center justify-between text-xs">
          <span class="text-surface-500">Budget commitments</span>
          <span class="text-blue-400">-{fmt(safeToSpend.budgetRemaining)}</span>
        </div>
      {/if}
    </div>
  {:else}
    <!-- Empty state -->
    <div class="flex flex-col items-center justify-center py-6 text-center">
      <svg
        aria-hidden="true"
        class="h-8 w-8 text-surface-600"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        stroke-width="1.5"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z"
        />
      </svg>
      <p class="mt-2 text-xs text-surface-500">
        <a href="/accounts" class="text-primary-400 hover:text-primary-300">Link Accounts</a>
        to see your safe-to-spend amount
      </p>
    </div>
  {/if}
</Card>
