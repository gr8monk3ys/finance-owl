<script lang="ts">
  import { Card } from '#lib/components/ui/index.ts';
  import { formatCurrency as fmt } from '@finance-owl/shared';

  interface Props {
    netWorth: {
      assets: number;
      liabilities: number;
      netWorth: number;
      accountCount: number;
    };
  }

  let { netWorth }: Props = $props();
</script>

<Card class="h-full">
  <div class="flex items-center justify-between">
    <h3 class="text-sm font-medium text-surface-400">Net Worth</h3>
  </div>

  {#if netWorth.accountCount > 0}
    <p class="mt-2 text-2xl font-bold {netWorth.netWorth >= 0 ? 'text-white' : 'text-red-400'}">
      {fmt(netWorth.netWorth)}
    </p>

    <div class="mt-3 space-y-2">
      <div class="flex items-center justify-between">
        <span class="text-xs text-surface-400">Assets</span>
        <span class="text-xs font-medium text-green-400">{fmt(netWorth.assets)}</span>
      </div>
      <div class="flex items-center justify-between">
        <span class="text-xs text-surface-400">Liabilities</span>
        <span class="text-xs font-medium text-red-400">{fmt(netWorth.liabilities)}</span>
      </div>
    </div>
  {:else}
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
        to see your net worth
      </p>
    </div>
  {/if}
</Card>
