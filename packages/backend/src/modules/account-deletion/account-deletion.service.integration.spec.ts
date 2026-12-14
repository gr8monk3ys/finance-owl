import { fromPartial } from '@total-typescript/shoehorn';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import type { BankSyncService } from '../bank-sync/bank-sync.service';
import type { BillingService } from '../billing/billing.service';
import { subscriptionPlans, userSubscriptions } from '../billing/billing.schema';
import type { EmailService } from '../email/email.service';
import { savingsContributions, savingsGoals } from '../savings-goals/savings-goals.schema';
import { dataDeletionRequests } from './account-deletion.schema';
import { AccountDeletionService } from './account-deletion.service';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-11-15T12:00:00Z');

describe('AccountDeletionService against Postgres', () => {
  let t: TestDatabase;
  let make: ReturnType<typeof fixtures>;
  let service: AccountDeletionService;
  // Email, Plaid and Stripe are external: faked at their own boundary.
  const sendEmail = vi.fn<EmailService['sendEmail']>();
  const unlinkItem = vi.fn<BankSyncService['unlinkItem']>();
  const cancelSubscription = vi.fn<BillingService['cancelSubscription']>();

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new AccountDeletionService(
      t.db,
      fromPartial<EmailService>({ sendEmail }),
      new ConfigService({ FRONTEND_URL: 'http://localhost:3000' }),
      fromPartial<BankSyncService>({ unlinkItem }),
      fromPartial<BillingService>({ cancelSubscription }),
    );
  });
  afterAll(() => t.close());

  beforeEach(() => {
    sendEmail.mockReset().mockResolvedValue(true);
    unlinkItem.mockReset().mockResolvedValue(undefined);
    cancelSubscription.mockReset().mockResolvedValue(fromPartial({ canceled: true }));
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  const requestsOf = (userId: string) =>
    t.db.select().from(dataDeletionRequests).where(eq(dataDeletionRequests.userId, userId));
  const insertRequest = async (
    userId: string,
    overrides: Partial<typeof dataDeletionRequests.$inferInsert> = {},
  ) =>
    (
      await t.db
        .insert(dataDeletionRequests)
        .values({
          userId,
          status: 'pending',
          scheduledAt: new Date(NOW.getTime() + DAY).toISOString(),
          ...overrides,
        })
        .returning()
    )[0]!;
  const userExists = async (userId: string) =>
    (await t.db.select().from(schema.users).where(eq(schema.users.id, userId))).length === 1;

  describe('requestDeletion', () => {
    it('opens a pending request scheduled 14 days out and emails the user', async () => {
      const user = await make.user();

      const status = await service.requestDeletion(user.id, 'Switching services');

      expect(status).toMatchObject({
        status: 'pending_deletion',
        scheduledAt: new Date(NOW.getTime() + 14 * DAY).toISOString(),
        daysRemaining: 14,
      });
      expect(await requestsOf(user.id)).toMatchObject([
        {
          status: 'pending',
          reason: 'Switching services',
          scheduledAt: new Date(NOW.getTime() + 14 * DAY).toISOString(),
        },
      ]);
      expect(sendEmail).toHaveBeenCalledWith(
        user.email,
        expect.stringContaining('Account Deletion Requested'),
        expect.any(String),
        expect.any(String),
      );
    });

    it('throws ConflictException while a request is pending and does not email or add a row', async () => {
      const user = await make.user();
      await insertRequest(user.id);

      await expect(service.requestDeletion(user.id)).rejects.toThrow(ConflictException);

      expect(await requestsOf(user.id)).toHaveLength(1);
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('allows a new request after the previous one was cancelled', async () => {
      const user = await make.user();
      await insertRequest(user.id, { status: 'cancelled' });

      await expect(service.requestDeletion(user.id)).resolves.toMatchObject({
        status: 'pending_deletion',
      });
    });

    it('throws NotFoundException for an unknown user', async () => {
      await expect(service.requestDeletion('00000000-0000-0000-0000-000000000000')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('cancelDeletion', () => {
    it('cancels the pending request and emails the user', async () => {
      const user = await make.user();
      await insertRequest(user.id);

      expect(await service.cancelDeletion(user.id)).toEqual({ status: 'cancelled' });

      expect(await requestsOf(user.id)).toMatchObject([{ status: 'cancelled' }]);
      expect((await requestsOf(user.id))[0]!.completedAt).not.toBeNull();
      expect(sendEmail).toHaveBeenCalledWith(
        user.email,
        expect.stringContaining('Cancelled'),
        expect.any(String),
        expect.any(String),
      );
    });

    it('throws NotFoundException when nothing is pending', async () => {
      const user = await make.user();
      await insertRequest(user.id, { status: 'cancelled' });
      await expect(service.cancelDeletion(user.id)).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException once the grace period has expired and keeps the request pending', async () => {
      const user = await make.user();
      await insertRequest(user.id, { scheduledAt: new Date(NOW.getTime() - 1000).toISOString() });

      await expect(service.cancelDeletion(user.id)).rejects.toThrow(BadRequestException);

      expect(await requestsOf(user.id)).toMatchObject([{ status: 'pending' }]);
    });
  });

  describe('executeDeletion', () => {
    const due = () => ({ scheduledAt: new Date(NOW.getTime() - 1000).toISOString() });

    /** A user who owns a row in every table the deletion has to clear. */
    async function populatedUser() {
      const user = await make.user();
      const account = await make.account(user.id);
      const category = await make.category(user.id);
      const txn = await make.transaction(user.id, account.id, { categoryId: category.id });
      await t.db
        .insert(schema.transactionSplits)
        .values({ transactionId: txn.id, categoryId: category.id, amount: 5 });
      const [budget] = await t.db
        .insert(schema.budgets)
        .values({ userId: user.id, categoryId: category.id, amount: 100, period: 'monthly' })
        .returning();
      await t.db.insert(schema.budgetPeriods).values({
        budgetId: budget!.id,
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        budgetedAmount: 100,
      });
      await t.db.insert(schema.budgetAlerts).values({
        budgetId: budget!.id,
        userId: user.id,
        thresholdPercent: 80,
        actualPercent: 85,
        periodStart: '2026-11-01',
      });
      const [goal] = await t.db
        .insert(savingsGoals)
        .values({ userId: user.id, name: 'Trip', targetAmount: 1000 })
        .returning();
      await t.db
        .insert(savingsContributions)
        .values({ goalId: goal!.id, amount: 50, date: '2026-11-01' });
      await t.db
        .insert(schema.notifications)
        .values({ userId: user.id, type: 'x', title: 't', body: 'b' });
      await t.db.insert(schema.sessions).values({
        userId: user.id,
        refreshToken: `r-${user.id}`,
        expiresAt: '2027-01-01T00:00:00Z',
      });
      await t.db.insert(schema.auditLog).values({
        userId: user.id,
        action: 'login',
        entityType: 'user',
        ipAddress: '203.0.113.9',
        details: '{"email":"private"}',
      });
      return { user, account, txn, budget: budget!, goal: goal! };
    }

    const countsFor = async (
      userId: string,
      ids: { txnId: string; budgetId: string; goalId: string },
    ) => ({
      user: (await t.db.select().from(schema.users).where(eq(schema.users.id, userId))).length,
      accounts: (
        await t.db.select().from(schema.accounts).where(eq(schema.accounts.userId, userId))
      ).length,
      transactions: (
        await t.db.select().from(schema.transactions).where(eq(schema.transactions.userId, userId))
      ).length,
      splits: (
        await t.db
          .select()
          .from(schema.transactionSplits)
          .where(eq(schema.transactionSplits.transactionId, ids.txnId))
      ).length,
      budgets: (await t.db.select().from(schema.budgets).where(eq(schema.budgets.userId, userId)))
        .length,
      periods: (
        await t.db
          .select()
          .from(schema.budgetPeriods)
          .where(eq(schema.budgetPeriods.budgetId, ids.budgetId))
      ).length,
      alerts: (
        await t.db.select().from(schema.budgetAlerts).where(eq(schema.budgetAlerts.userId, userId))
      ).length,
      goals: (await t.db.select().from(savingsGoals).where(eq(savingsGoals.userId, userId))).length,
      contributions: (
        await t.db
          .select()
          .from(savingsContributions)
          .where(eq(savingsContributions.goalId, ids.goalId))
      ).length,
      notifications: (
        await t.db
          .select()
          .from(schema.notifications)
          .where(eq(schema.notifications.userId, userId))
      ).length,
      sessions: (
        await t.db.select().from(schema.sessions).where(eq(schema.sessions.userId, userId))
      ).length,
      requests: (await requestsOf(userId)).length,
    });

    it('removes every row of the user, keeps other users untouched, and emails the confirmation', async () => {
      const gone = await populatedUser();
      const kept = await populatedUser();
      await insertRequest(gone.user.id, due());
      await insertRequest(kept.user.id, due());
      const ids = (p: typeof gone) => ({
        txnId: p.txn.id,
        budgetId: p.budget.id,
        goalId: p.goal.id,
      });

      await service.executeDeletion(gone.user.id);

      expect(await countsFor(gone.user.id, ids(gone))).toEqual({
        user: 0,
        accounts: 0,
        transactions: 0,
        splits: 0,
        budgets: 0,
        periods: 0,
        alerts: 0,
        goals: 0,
        contributions: 0,
        notifications: 0,
        sessions: 0,
        requests: 0,
      });
      expect(await countsFor(kept.user.id, ids(kept))).toEqual({
        user: 1,
        accounts: 1,
        transactions: 1,
        splits: 1,
        budgets: 1,
        periods: 1,
        alerts: 1,
        goals: 1,
        contributions: 1,
        notifications: 1,
        sessions: 1,
        requests: 1,
      });
      expect(sendEmail).toHaveBeenCalledWith(
        gone.user.email,
        expect.stringContaining('Account Deleted'),
        expect.any(String),
        expect.any(String),
      );
    });

    it('anonymizes the audit log instead of deleting it', async () => {
      const { user } = await populatedUser();
      await insertRequest(user.id, due());

      await service.executeDeletion(user.id);

      const rows = await t.db
        .select()
        .from(schema.auditLog)
        .where(
          eq(
            schema.auditLog.details,
            JSON.stringify({ anonymized: true, reason: 'account_deletion' }),
          ),
        );
      expect(rows.length).toBeGreaterThanOrEqual(1);
      expect(rows.every((r) => r.userId === null && r.ipAddress === null)).toBe(true);
    });

    it('throws NotFoundException when nothing is pending and deletes nothing', async () => {
      const { user } = await populatedUser();
      await expect(service.executeDeletion(user.id)).rejects.toThrow(NotFoundException);
      expect(await userExists(user.id)).toBe(true);
    });

    it('throws BadRequestException before the grace period ends and deletes nothing', async () => {
      const { user } = await populatedUser();
      await insertRequest(user.id);

      await expect(service.executeDeletion(user.id)).rejects.toThrow(BadRequestException);

      expect(await userExists(user.id)).toBe(true);
      expect(await requestsOf(user.id)).toMatchObject([{ status: 'pending' }]);
      expect(unlinkItem).not.toHaveBeenCalled();
    });

    it('unlinks each Plaid item of the user and no one else', async () => {
      const user = await make.user();
      const other = await make.user();
      const items = await t.db
        .insert(schema.plaidItems)
        .values([
          { userId: user.id, plaidItemId: `p-${user.id}-1`, accessToken: 'a' },
          { userId: user.id, plaidItemId: `p-${user.id}-2`, accessToken: 'b' },
          { userId: other.id, plaidItemId: `p-${other.id}`, accessToken: 'c' },
        ])
        .returning();
      await insertRequest(user.id, due());

      await service.executeDeletion(user.id);

      expect(unlinkItem.mock.calls.map(([, itemId]) => itemId).sort()).toEqual(
        items
          .filter((i) => i.userId === user.id)
          .map((i) => i.id)
          .sort(),
      );
      expect(unlinkItem.mock.calls.every(([userId]) => userId === user.id)).toBe(true);
    });

    it('still deletes the account when Plaid revocation fails', async () => {
      const user = await make.user();
      await t.db
        .insert(schema.plaidItems)
        .values({ userId: user.id, plaidItemId: `p-${user.id}`, accessToken: 'a' });
      await insertRequest(user.id, due());
      unlinkItem.mockRejectedValueOnce(new Error('Plaid down'));

      await service.executeDeletion(user.id);

      expect(await userExists(user.id)).toBe(false);
    });

    async function subscribe(userId: string, stripeSubscriptionId: string | null) {
      const [plan] = await t.db.insert(subscriptionPlans).values({ name: 'premium' }).returning();
      await t.db
        .insert(userSubscriptions)
        .values({ userId, planId: plan!.id, stripeSubscriptionId, status: 'active' });
    }

    it('cancels an active Stripe subscription immediately, not at period end', async () => {
      const user = await make.user();
      await subscribe(user.id, 'sub_123');
      await insertRequest(user.id, due());

      await service.executeDeletion(user.id);

      expect(cancelSubscription).toHaveBeenCalledExactlyOnceWith(user.id, false);
      expect(await userExists(user.id)).toBe(false);
    });

    it('does not call Stripe for a user without a Stripe subscription', async () => {
      const user = await make.user();
      await subscribe(user.id, null);
      await insertRequest(user.id, due());

      await service.executeDeletion(user.id);

      expect(cancelSubscription).not.toHaveBeenCalled();
    });

    it('still deletes the account when Stripe cancellation fails', async () => {
      const user = await make.user();
      await subscribe(user.id, 'sub_123');
      await insertRequest(user.id, due());
      cancelSubscription.mockRejectedValueOnce(new Error('Stripe API error'));

      await service.executeDeletion(user.id);

      expect(await userExists(user.id)).toBe(false);
      expect(sendEmail).toHaveBeenCalledWith(
        user.email,
        expect.stringContaining('Account Deleted'),
        expect.any(String),
        expect.any(String),
      );
    });

    it('rolls back every delete and returns the request to pending when a step fails', async () => {
      const { user, account } = await populatedUser();
      await insertRequest(user.id, due());
      // Fails the last step (deleting the user) after everything before it succeeded.
      await t.db.execute(sql`
        create function zz_block_user_delete() returns trigger language plpgsql
        as $$ begin raise exception 'blocked'; end $$`);
      await t.db.execute(sql`
        create trigger zz_block before delete on users
        for each row execute function zz_block_user_delete()`);

      try {
        await expect(service.executeDeletion(user.id)).rejects.toThrow();
      } finally {
        await t.db.execute(sql`drop trigger zz_block on users`);
        await t.db.execute(sql`drop function zz_block_user_delete()`);
      }

      expect(await userExists(user.id)).toBe(true);
      expect(
        await t.db.select().from(schema.accounts).where(eq(schema.accounts.id, account.id)),
      ).toHaveLength(1);
      expect(await requestsOf(user.id)).toMatchObject([{ status: 'pending' }]);
    });

    it('deletes a user who joined a household and shared an account, leaving the household intact', async () => {
      const owner = await make.user();
      const member = await make.user();
      const memberAccount = await make.account(member.id);
      const ownerAccount = await make.account(owner.id);
      const [household] = await t.db
        .insert(schema.households)
        .values({ name: 'Home', ownerId: owner.id })
        .returning();
      await t.db.insert(schema.householdMembers).values([
        { householdId: household!.id, userId: owner.id, role: 'owner' },
        { householdId: household!.id, userId: member.id, role: 'editor' },
      ]);
      await t.db.insert(schema.sharedAccounts).values([
        { householdId: household!.id, accountId: memberAccount.id, sharedBy: member.id },
        { householdId: household!.id, accountId: ownerAccount.id, sharedBy: owner.id },
      ]);
      await insertRequest(member.id, due());

      await service.executeDeletion(member.id);

      expect(await userExists(member.id)).toBe(false);
      const remaining = await t.db
        .select()
        .from(schema.householdMembers)
        .where(eq(schema.householdMembers.householdId, household!.id));
      expect(remaining.map((m) => m.userId)).toEqual([owner.id]);
      const shared = await t.db
        .select()
        .from(schema.sharedAccounts)
        .where(eq(schema.sharedAccounts.householdId, household!.id));
      expect(shared.map((s) => s.accountId)).toEqual([ownerAccount.id]);
    });
  });

  describe('getDeletionStatus', () => {
    it('is none without a request', async () => {
      const user = await make.user();
      expect(await service.getDeletionStatus(user.id)).toEqual({ status: 'none' });
    });

    it('is none when the latest request is completed', async () => {
      const user = await make.user();
      await insertRequest(user.id, { status: 'completed' });
      expect(await service.getDeletionStatus(user.id)).toEqual({ status: 'none' });
    });

    it('reports the days remaining for a pending request', async () => {
      const user = await make.user();
      await insertRequest(user.id, {
        scheduledAt: new Date(NOW.getTime() + 3 * DAY - 1000).toISOString(),
      });
      expect(await service.getDeletionStatus(user.id)).toMatchObject({
        status: 'pending_deletion',
        daysRemaining: 3,
      });
    });

    it('never reports negative days remaining', async () => {
      const user = await make.user();
      await insertRequest(user.id, {
        scheduledAt: new Date(NOW.getTime() - 5 * DAY).toISOString(),
      });
      expect(await service.getDeletionStatus(user.id)).toMatchObject({ daysRemaining: 0 });
    });

    it('passes through the processing status', async () => {
      const user = await make.user();
      await insertRequest(user.id, { status: 'processing' });
      expect(await service.getDeletionStatus(user.id)).toMatchObject({ status: 'processing' });
    });
  });
});
