<script lang="ts">
  import { enhance } from '$app/forms';
  import type { ActionData } from './$types';
  import { Button, Card } from '#lib/components/ui/index.ts';

  let { form }: { form: ActionData } = $props();

  let deleting = $state(false);
  let deletionReason = $state('');
  let showDeletionConfirm = $state(false);
</script>

<svelte:head>
  <title>Privacy Settings - Finance Owl</title>
</svelte:head>

<div class="mx-auto max-w-2xl space-y-6">
  <div class="flex items-center gap-3">
    <a
      href="/settings"
      class="flex h-8 w-8 items-center justify-center rounded-lg text-surface-400 transition hover:bg-surface-700 hover:text-white"
      aria-label="Back to settings"
    >
      <svg
        aria-hidden="true"
        class="h-5 w-5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        stroke-width="2"
      >
        <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
      </svg>
    </a>
    <div>
      <h1 class="text-2xl font-bold text-white">Privacy & Data</h1>
      <p class="text-sm text-surface-400">Manage your data and privacy rights</p>
    </div>
  </div>

  {#if form?.success}
    <div role="status" class="rounded-lg bg-green-900/50 px-4 py-3 text-sm text-green-300">
      {form.message || 'Settings updated successfully.'}
    </div>
  {/if}

  {#if form?.error}
    <div role="alert" class="rounded-lg bg-red-900/50 px-4 py-3 text-sm text-red-300">
      {form.error}
    </div>
  {/if}

  <!-- Data Deletion -->
  <Card padding="none">
    <div class="space-y-6 p-6">
      <div>
        <h2 class="text-lg font-semibold text-white">Delete Your Data</h2>
        <p class="mt-1 text-sm text-surface-400">
          Request permanent deletion of your account and all associated data. This action is
          irreversible and will be processed within 30 days.
        </p>
      </div>

      {#if !showDeletionConfirm}
        <Button
          variant="danger"
          onclick={() => (showDeletionConfirm = true)}
          class="w-full sm:w-auto"
        >
          <svg
            aria-hidden="true"
            class="mr-2 h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="2"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
            />
          </svg>
          Request Account Deletion
        </Button>
      {:else}
        <div class="rounded-lg border border-red-800/50 bg-red-900/20 p-4">
          <p class="mb-3 text-sm font-medium text-red-300">
            Are you sure? This will permanently delete all your data including accounts,
            transactions, budgets, and settings.
          </p>
          <form
            method="POST"
            action="?/requestDeletion"
            use:enhance={() => {
              deleting = true;
              return async ({ update }) => {
                deleting = false;
                showDeletionConfirm = false;
                await update();
              };
            }}
          >
            <div class="mb-4">
              <label for="deletion-reason" class="mb-1 block text-xs font-medium text-surface-300">
                Reason for leaving (optional)
              </label>
              <textarea
                autocomplete="off"
                id="deletion-reason"
                name="reason"
                bind:value={deletionReason}
                rows="2"
                class="w-full rounded-lg border border-surface-600 bg-surface-700 px-3 py-2 text-sm text-white placeholder-surface-400 focus-visible:border-primary-500 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
                placeholder="Help us improve by sharing why you're leaving…"></textarea>
            </div>
            <div class="flex gap-3">
              <Button type="submit" variant="danger" loading={deleting}>Confirm Deletion</Button>
              <Button variant="secondary" onclick={() => (showDeletionConfirm = false)}>
                Cancel
              </Button>
            </div>
          </form>
        </div>
      {/if}
    </div>
  </Card>

  <!-- Privacy Information -->
  <Card padding="none">
    <div class="space-y-4 p-6">
      <h2 class="text-lg font-semibold text-white">Your Privacy Rights</h2>
      <div class="space-y-3 text-sm text-surface-400">
        <div class="flex items-start gap-3">
          <svg
            aria-hidden="true"
            class="mt-0.5 h-4 w-4 shrink-0 text-primary-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="2"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
            />
          </svg>
          <p>
            <strong class="text-surface-300">Right to Erasure:</strong> Request complete deletion of your
            account and all associated data.
          </p>
        </div>
      </div>
    </div>
  </Card>
</div>
