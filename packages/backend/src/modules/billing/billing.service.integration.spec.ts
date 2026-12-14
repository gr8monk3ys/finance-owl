import { fromPartial } from '@total-typescript/shoehorn';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PLAN_FEATURES, PLANS, getPlanLimits } from '@finance-owl/shared';
import { eq } from 'drizzle-orm';
import type Stripe from 'stripe';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { BillingService } from './billing.service';
import {
  billingCustomers,
  invoices,
  stripeEvents,
  subscriptionPlans,
  usageTracking,
  userSubscriptions,
} from './billing.schema';

const PERIOD_START = 1767225600; // 2026-01-01T00:00:00Z
const PERIOD_END = 1769904000; // 2026-02-01T00:00:00Z

const PRICES = {
  STRIPE_PRICE_PRO_MONTHLY: 'price_pro_monthly',
  STRIPE_PRICE_PRO_YEARLY: 'price_pro_yearly',
  STRIPE_PRICE_PREMIUM_MONTHLY: 'price_premium_monthly',
  STRIPE_PRICE_PREMIUM_YEARLY: 'price_premium_yearly',
};

/** A Stripe subscription as the 2025+ API returns it: the period lives on the items. */
function stripeSubscription(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub_123',
    status: 'active',
    start_date: 1735689600,
    cancel_at: null,
    cancel_at_period_end: false,
    items: {
      data: [
        {
          id: 'si_1',
          current_period_start: PERIOD_START,
          current_period_end: PERIOD_END,
          price: { id: 'price_pro_monthly' },
        },
      ],
    },
    ...overrides,
  };
}

let seq = 0;
const uid = (prefix: string) => `${prefix}_${++seq}_${Math.random().toString(36).slice(2, 8)}`;

describe('BillingService against Postgres', () => {
  let t: TestDatabase;
  let make: ReturnType<typeof fixtures>;
  let service: BillingService;
  let unconfigured: BillingService;

  // Stripe is external: faked at its own boundary. Signature checking is its job,
  // so the fake accepts only the signature "valid" and otherwise parses the body.
  const stripe = {
    checkout: { sessions: { create: vi.fn() } },
    billingPortal: { sessions: { create: vi.fn() } },
    customers: { create: vi.fn(), update: vi.fn() },
    subscriptions: { retrieve: vi.fn(), update: vi.fn(), cancel: vi.fn() },
    webhooks: {
      constructEvent: vi.fn((body: Buffer, signature: string) => {
        if (signature !== 'valid') throw new Error('bad signature');
        return JSON.parse(body.toString());
      }),
    },
  };

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    const config = new ConfigService({
      ...PRICES,
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      FRONTEND_URL: 'http://localhost:3000',
    });
    service = new BillingService(t.db, config, fromPartial<Stripe>(stripe));
    unconfigured = new BillingService(t.db, new ConfigService({}), fromPartial<Stripe>(stripe));
    await service.getPlans();
  });
  afterAll(() => t.close());

  beforeEach(() => {
    for (const group of [
      stripe.checkout.sessions,
      stripe.billingPortal.sessions,
      stripe.customers,
      stripe.subscriptions,
    ]) {
      for (const fn of Object.values(group)) fn.mockReset();
    }
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const planId = async (name: string) =>
    (await t.db.select().from(subscriptionPlans).where(eq(subscriptionPlans.name, name)))[0]!.id;

  /** A user, optionally with a billing customer and a subscription row. */
  async function userWith(
    sub?: Partial<typeof userSubscriptions.$inferInsert> & { plan?: string },
    customerId?: string,
  ) {
    const user = await make.user();
    if (customerId) {
      await t.db.insert(billingCustomers).values({ userId: user.id, stripeCustomerId: customerId });
    }
    if (sub) {
      await t.db.insert(userSubscriptions).values({
        userId: user.id,
        planId: await planId(sub.plan ?? 'pro'),
        plan: 'pro',
        status: 'active',
        ...sub,
      });
    }
    return user;
  }
  const subOf = async (userId: string) =>
    (await t.db.select().from(userSubscriptions).where(eq(userSubscriptions.userId, userId)))[0];
  const invoicesOf = (userId: string) =>
    t.db.select().from(invoices).where(eq(invoices.userId, userId));

  describe('getPlans', () => {
    it('seeds free, pro and premium once, with parsed features and prices', async () => {
      const plans = await service.getPlans();
      await service.getPlans();

      expect(await t.db.select().from(subscriptionPlans)).toHaveLength(3);
      const byName = new Map(plans.map((p) => [p.name, p]));
      expect([...byName.keys()].sort()).toEqual(['free', 'premium', 'pro']);
      expect(byName.get('pro')!.features).toEqual(PLAN_FEATURES.pro);
      expect(Number(byName.get('pro')!.monthlyPrice)).toBe(PLANS.pro.monthlyPrice);
      expect(Number(byName.get('premium')!.yearlyPrice)).toBe(PLANS.premium.yearlyPrice);
      expect(Number(byName.get('free')!.monthlyPrice)).toBe(0);
    });

    it('lists only active plans', async () => {
      await t.db
        .update(subscriptionPlans)
        .set({ isActive: 0 })
        .where(eq(subscriptionPlans.name, 'premium'));
      try {
        expect((await service.getPlans()).map((p) => p.name).sort()).toEqual(['free', 'pro']);
      } finally {
        await t.db
          .update(subscriptionPlans)
          .set({ isActive: 1 })
          .where(eq(subscriptionPlans.name, 'premium'));
      }
    });
  });

  describe('customers', () => {
    it('creates a Stripe customer for a user once and stores the mapping', async () => {
      const user = await make.user();
      const customerId = uid('cus');
      stripe.customers.create.mockResolvedValue({ id: customerId });

      expect(await service.createCustomer(user.id, 'a@example.test', 'Ann')).toBe(customerId);
      expect(await service.createCustomer(user.id, 'a@example.test', 'Ann')).toBe(customerId);

      expect(stripe.customers.create).toHaveBeenCalledExactlyOnceWith({
        email: 'a@example.test',
        name: 'Ann',
        metadata: { userId: user.id },
      });
      const rows = await t.db
        .select()
        .from(billingCustomers)
        .where(eq(billingCustomers.userId, user.id));
      expect(rows.map((r) => r.stripeCustomerId)).toEqual([customerId]);
    });

    it("creates the customer from the user's own email and name", async () => {
      const user = await make.user({ email: `ann-${uid('e')}@example.test`, name: 'Ann' });
      stripe.customers.create.mockResolvedValue({ id: uid('cus') });

      await service.createCustomerForUser(user.id);

      expect(stripe.customers.create).toHaveBeenCalledWith({
        email: user.email,
        name: 'Ann',
        metadata: { userId: user.id },
      });
    });

    it('refuses an unknown user without calling Stripe', async () => {
      await expect(service.createCustomerForUser('missing-user')).rejects.toThrow(
        NotFoundException,
      );
      expect(stripe.customers.create).not.toHaveBeenCalled();
    });

    it('pushes only the changed details to Stripe', async () => {
      const customerId = uid('cus');
      const user = await userWith(undefined, customerId);

      await service.syncCustomerDetails(user.id, { email: 'new@example.test' });

      expect(stripe.customers.update).toHaveBeenCalledExactlyOnceWith(customerId, {
        email: 'new@example.test',
      });
    });

    it('does nothing for a user without a Stripe customer or without changes', async () => {
      const bare = await make.user();
      const customer = await userWith(undefined, uid('cus'));

      await service.syncCustomerDetails(bare.id, { email: 'x@example.test' });
      await service.syncCustomerDetails(customer.id, {});

      expect(stripe.customers.update).not.toHaveBeenCalled();
    });
  });

  describe('checkout', () => {
    it('opens a subscription checkout for the known customer, tagging the user', async () => {
      const customerId = uid('cus');
      const user = await userWith(undefined, customerId);
      stripe.checkout.sessions.create.mockResolvedValue({
        id: 'cs_1',
        url: 'https://stripe.test/cs_1',
      });

      const result = await service.createCheckoutSession(
        user.id,
        'price_pro_monthly',
        'https://ok',
        'https://no',
      );

      expect(result).toEqual({ url: 'https://stripe.test/cs_1', sessionId: 'cs_1' });
      expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          customer: customerId,
          mode: 'subscription',
          line_items: [{ price: 'price_pro_monthly', quantity: 1 }],
          success_url: 'https://ok',
          cancel_url: 'https://no',
          metadata: { userId: user.id },
          subscription_data: { metadata: { userId: user.id } },
        }),
      );
    });

    it('rejects anything that is not a Stripe price id', async () => {
      const user = await userWith(undefined, uid('cus'));
      await expect(
        service.createCheckoutSession(user.id, 'prod_nope', 'https://ok', 'https://no'),
      ).rejects.toThrow(BadRequestException);
      expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    });

    it('adopts the customer id of a legacy subscription row instead of creating a new customer', async () => {
      const customerId = uid('cus');
      const user = await userWith({ plan: 'pro', stripeCustomerId: customerId });
      stripe.checkout.sessions.create.mockResolvedValue({ id: 'cs_2', url: null });

      await service.createCheckoutSession(user.id, 'price_pro_monthly', 'https://ok', 'https://no');

      expect(stripe.customers.create).not.toHaveBeenCalled();
      expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({ customer: customerId }),
      );
      const [mapped] = await t.db
        .select()
        .from(billingCustomers)
        .where(eq(billingCustomers.userId, user.id));
      expect(mapped!.stripeCustomerId).toBe(customerId);
    });

    it('resolves the price of a plan and interval from configuration', async () => {
      const user = await userWith(undefined, uid('cus'));
      stripe.checkout.sessions.create.mockResolvedValue({ id: 'cs_3', url: 'u' });

      for (const [plan, interval, price] of [
        ['pro', 'month', 'price_pro_monthly'],
        ['pro', 'year', 'price_pro_yearly'],
        ['premium', 'month', 'price_premium_monthly'],
        ['premium', 'year', 'price_premium_yearly'],
      ] as const) {
        stripe.checkout.sessions.create.mockClear();
        await service.createCheckoutSessionByPlan(user.id, await planId(plan), interval);
        expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
          expect.objectContaining({
            line_items: [{ price, quantity: 1 }],
            success_url: 'http://localhost:3000/settings/billing?success=true',
            cancel_url: 'http://localhost:3000/settings/billing?canceled=true',
          }),
        );
      }
    });

    it('refuses an unknown plan, the free plan, and a plan with no configured price', async () => {
      const user = await userWith(undefined, uid('cus'));

      await expect(
        service.createCheckoutSessionByPlan(user.id, 'missing', 'month'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.createCheckoutSessionByPlan(user.id, await planId('free'), 'month'),
      ).rejects.toThrow('free plan');
      await expect(
        unconfigured.createCheckoutSessionByPlan(user.id, await planId('pro'), 'month'),
      ).rejects.toThrow('price not configured');
      expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    });
  });

  describe('createPortalSession', () => {
    it('opens the portal for the customer, returning to the billing page by default', async () => {
      const customerId = uid('cus');
      const user = await userWith(undefined, customerId);
      stripe.billingPortal.sessions.create.mockResolvedValue({ url: 'https://portal.test' });

      expect(await service.createPortalSession(user.id)).toEqual({ url: 'https://portal.test' });
      await service.createPortalSession(user.id, 'https://back');

      expect(stripe.billingPortal.sessions.create.mock.calls).toEqual([
        [{ customer: customerId, return_url: 'http://localhost:3000/settings/billing' }],
        [{ customer: customerId, return_url: 'https://back' }],
      ]);
    });

    it('falls back to the customer id on a legacy subscription row', async () => {
      const customerId = uid('cus');
      const user = await userWith({ plan: 'pro', stripeCustomerId: customerId });
      stripe.billingPortal.sessions.create.mockResolvedValue({ url: 'u' });

      await service.createPortalSession(user.id);

      expect(stripe.billingPortal.sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({ customer: customerId }),
      );
    });

    it('asks a user without any billing account to subscribe first', async () => {
      const user = await make.user();
      await expect(service.createPortalSession(user.id)).rejects.toThrow(BadRequestException);
    });
  });

  describe('subscription state and feature gating', () => {
    it('treats a user without a subscription as free', async () => {
      const user = await make.user();

      const info = await service.getSubscription(user.id);

      expect(info).toMatchObject({
        planName: 'free',
        status: 'active',
        stripeSubscriptionId: null,
        cancelAtPeriodEnd: false,
      });
      expect(await service.isPremium(user.id)).toBe(false);
    });

    it('reports an active paid subscription with its period and cancellation flag', async () => {
      const user = await userWith({
        plan: 'premium',
        stripeSubscriptionId: uid('sub'),
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        currentPeriodEnd: '2026-02-01T00:00:00.000Z',
        cancelAtPeriodEnd: 1,
      });

      const info = await service.getSubscription(user.id);

      expect(info).toMatchObject({
        planName: 'premium',
        status: 'active',
        currentPeriodStart: '2026-01-01T00:00:00.000Z',
        currentPeriodEnd: '2026-02-01T00:00:00.000Z',
        cancelAtPeriodEnd: true,
        features: PLANS.premium.features,
      });
    });

    it.each([
      ['active', 'pro'],
      ['trialing', 'pro'],
      ['past_due', 'free'],
      ['canceled', 'free'],
    ])('a %s pro subscription is gated as %s', async (status, expected) => {
      const user = await userWith({ plan: 'pro', status });

      const info = await service.getSubscription(user.id);

      expect(info.planName).toBe(expected);
      expect(info.status).toBe(status);
      expect(await service.isPremium(user.id)).toBe(expected !== 'free');
    });

    it('answers tier and feature questions from the effective plan', async () => {
      const pro = await userWith({ plan: 'pro' });
      const free = await make.user();

      expect(await service.hasMinimumPlan(pro.id, 'pro')).toBe(true);
      expect(await service.hasMinimumPlan(pro.id, 'premium')).toBe(false);
      expect(await service.hasMinimumPlan(free.id, 'pro')).toBe(false);
      const proFeature = PLAN_FEATURES.pro.find((f) => !PLAN_FEATURES.free.includes(f))!;
      expect(await service.canAccess(pro.id, proFeature)).toBe(true);
      expect(await service.getFeatureAccess(free.id, proFeature)).toBe(false);
    });

    it('lists the features and limits of the effective plan, with "unlimited" for -1', async () => {
      for (const plan of ['pro', 'premium'] as const) {
        const user = await userWith({ plan });
        const limits = getPlanLimits(plan);

        const result = await service.getUserFeatures(user.id);

        expect(result.plan).toBe(plan);
        expect(result.features).toEqual(PLAN_FEATURES[plan]);
        expect(result.limits.linked_accounts).toBe(
          limits.maxLinkedAccounts === -1 ? 'unlimited' : limits.maxLinkedAccounts,
        );
        expect(result.limits.ai_chat_daily).toBe(
          limits.aiChatMessagesPerDay === -1 ? 'unlimited' : limits.aiChatMessagesPerDay,
        );
      }
    });

    it('enforces the linked-account limit of the effective plan at its boundary', async () => {
      for (const plan of ['free', 'pro', 'premium'] as const) {
        const user = plan === 'free' ? await make.user() : await userWith({ plan });
        const limit = getPlanLimits(plan).maxLinkedAccounts;

        if (limit === -1) {
          expect(await service.checkLinkedAccountLimit(user.id, 1000)).toEqual({
            allowed: true,
            limit: -1,
            current: 1000,
          });
        } else {
          expect((await service.checkLinkedAccountLimit(user.id, limit - 1)).allowed).toBe(true);
          expect(await service.checkLinkedAccountLimit(user.id, limit)).toEqual({
            allowed: false,
            limit,
            current: limit,
          });
        }
      }
    });

    it('returns the subscription row with its parsed plan, or the free plan when there is none', async () => {
      const user = await userWith({ plan: 'premium', status: 'trialing' });
      const bare = await make.user();

      const withSub = await service.getUserSubscription(user.id);
      const without = await service.getUserSubscription(bare.id);

      expect(withSub).toMatchObject({
        status: 'trialing',
        plan: { name: 'premium', features: PLAN_FEATURES.premium },
      });
      expect(without).toMatchObject({
        status: 'active',
        cancelAtPeriodEnd: 0,
        plan: { name: 'free' },
      });
    });
  });

  describe('cancelSubscription', () => {
    it('schedules cancellation at period end and reports the date Stripe gave', async () => {
      const user = await userWith({ plan: 'pro', stripeSubscriptionId: 'sub_c1' });
      stripe.subscriptions.update.mockResolvedValue({ cancel_at: PERIOD_END });

      const result = await service.cancelSubscription(user.id);

      expect(result).toEqual({
        canceled: true,
        effectiveDate: new Date(PERIOD_END * 1000).toISOString(),
      });
      expect(stripe.subscriptions.update).toHaveBeenCalledWith('sub_c1', {
        cancel_at_period_end: true,
      });
      expect(await subOf(user.id)).toMatchObject({
        cancelAtPeriodEnd: 1,
        status: 'active',
        plan: 'pro',
      });
    });

    it('falls back to the stored period end when Stripe returns no cancel date', async () => {
      const user = await userWith({
        plan: 'pro',
        stripeSubscriptionId: 'sub_c2',
        currentPeriodEnd: '2026-02-01T00:00:00.000Z',
      });
      stripe.subscriptions.update.mockResolvedValue({ cancel_at: null });

      expect((await service.cancelSubscription(user.id)).effectiveDate).toBe(
        '2026-02-01T00:00:00.000Z',
      );
    });

    it('cancels immediately by dropping the user to the free plan and forgetting the Stripe ids', async () => {
      const user = await userWith({
        plan: 'pro',
        stripeSubscriptionId: 'sub_c3',
        stripePriceId: 'price_pro_monthly',
        cancelAtPeriodEnd: 1,
      });
      stripe.subscriptions.cancel.mockResolvedValue({});

      const result = await service.cancelSubscription(user.id, false);

      expect(stripe.subscriptions.cancel).toHaveBeenCalledWith('sub_c3');
      expect(Date.parse(result.effectiveDate!)).not.toBeNaN();
      expect(await subOf(user.id)).toMatchObject({
        status: 'canceled',
        plan: 'free',
        planId: await planId('free'),
        stripeSubscriptionId: null,
        stripePriceId: null,
        cancelAtPeriodEnd: 0,
      });
      expect((await service.getSubscription(user.id)).planName).toBe('free');
    });

    it('leaves the row untouched when Stripe fails', async () => {
      const user = await userWith({ plan: 'pro', stripeSubscriptionId: 'sub_c4' });
      stripe.subscriptions.update.mockRejectedValue(new Error('Stripe down'));

      await expect(service.cancelSubscription(user.id)).rejects.toThrow('Stripe down');

      expect(await subOf(user.id)).toMatchObject({ cancelAtPeriodEnd: 0, status: 'active' });
    });

    it('refuses a user with no subscription or one that is already canceled', async () => {
      const none = await make.user();
      const canceled = await userWith({
        plan: 'pro',
        status: 'canceled',
        stripeSubscriptionId: 'sub_c5',
      });

      await expect(service.cancelSubscription(none.id)).rejects.toThrow(BadRequestException);
      await expect(service.cancelSubscription(canceled.id)).rejects.toThrow('already canceled');
      expect(stripe.subscriptions.update).not.toHaveBeenCalled();
    });
  });

  describe('resumeSubscription', () => {
    it('clears a scheduled cancellation at Stripe and locally', async () => {
      const user = await userWith({
        plan: 'pro',
        stripeSubscriptionId: 'sub_r1',
        cancelAtPeriodEnd: 1,
      });
      stripe.subscriptions.update.mockResolvedValue({});

      expect(await service.resumeSubscription(user.id)).toEqual({ resumed: true });

      expect(stripe.subscriptions.update).toHaveBeenCalledWith('sub_r1', {
        cancel_at_period_end: false,
      });
      expect((await subOf(user.id))!.cancelAtPeriodEnd).toBe(0);
    });

    it('refuses when there is nothing to resume', async () => {
      const none = await make.user();
      const notScheduled = await userWith({
        plan: 'pro',
        stripeSubscriptionId: 'sub_r2',
        cancelAtPeriodEnd: 0,
      });

      await expect(service.resumeSubscription(none.id)).rejects.toThrow(BadRequestException);
      await expect(service.resumeSubscription(notScheduled.id)).rejects.toThrow(
        'not scheduled for cancellation',
      );
      expect(stripe.subscriptions.update).not.toHaveBeenCalled();
    });

    it('leaves the flag set when Stripe fails', async () => {
      const user = await userWith({
        plan: 'pro',
        stripeSubscriptionId: 'sub_r3',
        cancelAtPeriodEnd: 1,
      });
      stripe.subscriptions.update.mockRejectedValue(new Error('Stripe down'));

      await expect(service.resumeSubscription(user.id)).rejects.toThrow('Stripe down');

      expect((await subOf(user.id))!.cancelAtPeriodEnd).toBe(1);
    });
  });

  describe('trackUsage', () => {
    const usage = (userId: string) =>
      t.db.select().from(usageTracking).where(eq(usageTracking.userId, userId));

    it('accumulates a feature within a month and keeps features apart', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 2, 10, 12));
      const user = await make.user();

      await service.trackUsage(user.id, 'api_calls');
      await service.trackUsage(user.id, 'api_calls', 4);
      await service.trackUsage(user.id, 'ai_chat');

      const rows = await usage(user.id);
      expect(rows.map((r) => [r.feature, r.count]).sort()).toEqual([
        ['ai_chat', 1],
        ['api_calls', 5],
      ]);
    });

    it('starts a fresh count in a new month', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const user = await make.user();
      vi.setSystemTime(new Date(2026, 2, 31, 12));
      await service.trackUsage(user.id, 'api_calls', 3);
      vi.setSystemTime(new Date(2026, 3, 1, 12));
      await service.trackUsage(user.id, 'api_calls', 2);

      expect((await usage(user.id)).map((r) => r.count).sort()).toEqual([2, 3]);
    });
  });

  describe('getUserInvoices', () => {
    it("lists the user's invoices oldest first, and nobody else's", async () => {
      const user = await make.user();
      const other = await make.user();
      const base = { currency: 'usd', status: 'paid' };
      await t.db.insert(invoices).values([
        {
          ...base,
          userId: user.id,
          stripeInvoiceId: uid('in'),
          amount: 20,
          createdAt: new Date('2026-02-01'),
        },
        {
          ...base,
          userId: user.id,
          stripeInvoiceId: uid('in'),
          amount: 10,
          createdAt: new Date('2026-01-01'),
        },
        { ...base, userId: other.id, stripeInvoiceId: uid('in'), amount: 99 },
      ]);

      expect((await service.getUserInvoices(user.id)).map((i) => Number(i.amount))).toEqual([
        10, 20,
      ]);
    });
  });

  describe('handleWebhook', () => {
    const event = (type: string, object: unknown, id = uid('evt')) => ({
      id,
      type,
      data: { object },
    });
    const deliver = (e: ReturnType<typeof event>, signature = 'valid') =>
      service.handleWebhook(Buffer.from(JSON.stringify(e)), signature);
    const claimed = async (id: string) =>
      (await t.db.select().from(stripeEvents).where(eq(stripeEvents.id, id))).length;
    const checkout = (userId: string, subscription = 'sub_new', customer = 'cus_new') => ({
      id: 'cs_1',
      metadata: { userId },
      subscription,
      customer,
    });

    it('rejects a body whose signature does not verify and records nothing', async () => {
      const e = event('checkout.session.completed', {});

      await expect(deliver(e, 'forged')).rejects.toThrow('Invalid webhook signature');

      expect(await claimed(e.id)).toBe(0);
    });

    describe('checkout.session.completed', () => {
      it('activates the plan of the purchased price, with the period from the subscription items', async () => {
        const user = await make.user();
        const [subId, cusId] = [uid('sub'), uid('cus')];
        stripe.subscriptions.retrieve.mockResolvedValue(stripeSubscription({ id: subId }));

        await deliver(event('checkout.session.completed', checkout(user.id, subId, cusId)));

        expect(await subOf(user.id)).toMatchObject({
          plan: 'pro',
          planId: await planId('pro'),
          status: 'active',
          stripeSubscriptionId: subId,
          stripeCustomerId: cusId,
          stripePriceId: 'price_pro_monthly',
          currentPeriodStart: '2026-01-01T00:00:00.000Z',
          currentPeriodEnd: '2026-02-01T00:00:00.000Z',
          cancelAtPeriodEnd: 0,
        });
        const [customer] = await t.db
          .select()
          .from(billingCustomers)
          .where(eq(billingCustomers.userId, user.id));
        expect(customer!.stripeCustomerId).toBe(cusId);
      });

      it('upgrades an existing subscriber in place and keeps their billing customer', async () => {
        const cusId = uid('cus');
        const user = await userWith({ plan: 'pro', stripeSubscriptionId: uid('sub') }, cusId);
        stripe.subscriptions.retrieve.mockResolvedValue(
          stripeSubscription({
            id: 'sub_up',
            items: {
              data: [
                {
                  current_period_start: PERIOD_START,
                  current_period_end: PERIOD_END,
                  price: { id: 'price_premium_yearly' },
                },
              ],
            },
          }),
        );

        await deliver(event('checkout.session.completed', checkout(user.id, 'sub_up', cusId)));

        expect(await subOf(user.id)).toMatchObject({
          plan: 'premium',
          planId: await planId('premium'),
          stripeSubscriptionId: 'sub_up',
        });
        expect(
          await t.db.select().from(billingCustomers).where(eq(billingCustomers.userId, user.id)),
        ).toHaveLength(1);
      });

      it('ignores a session that carries no user id', async () => {
        const e = event('checkout.session.completed', {
          id: 'cs_x',
          metadata: {},
          subscription: 's',
          customer: 'c',
        });

        await deliver(e);

        expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
      });

      it('fails on a price it cannot map to a plan, writes nothing, and releases the claim so the retry can run', async () => {
        const user = await make.user();
        const subId = uid('sub');
        const e = event('checkout.session.completed', checkout(user.id, subId, uid('cus')));
        stripe.subscriptions.retrieve.mockResolvedValue(
          stripeSubscription({
            items: {
              data: [
                { current_period_start: 1, current_period_end: 2, price: { id: 'price_mystery' } },
              ],
            },
          }),
        );

        await expect(deliver(e)).rejects.toThrow('Cannot map Stripe price "price_mystery"');

        expect(await subOf(user.id)).toBeUndefined();
        expect(await claimed(e.id)).toBe(0);

        stripe.subscriptions.retrieve.mockResolvedValue(stripeSubscription({ id: subId }));
        await deliver(e);
        expect((await subOf(user.id))!.plan).toBe('pro');
      });
    });

    describe('idempotency', () => {
      it('applies a redelivered event once', async () => {
        const user = await make.user();
        const e = event('checkout.session.completed', checkout(user.id, uid('sub'), uid('cus')));
        stripe.subscriptions.retrieve.mockResolvedValue(stripeSubscription());

        await deliver(e);
        await deliver(e);

        expect(stripe.subscriptions.retrieve).toHaveBeenCalledTimes(1);
        expect(await claimed(e.id)).toBe(1);
      });

      it('applies one event once when two deliveries race', async () => {
        const user = await make.user();
        const e = event('checkout.session.completed', checkout(user.id, uid('sub'), uid('cus')));
        stripe.subscriptions.retrieve.mockResolvedValue(stripeSubscription());

        await Promise.all([deliver(e), deliver(e), deliver(e)]);

        expect(stripe.subscriptions.retrieve).toHaveBeenCalledTimes(1);
        expect(
          await t.db.select().from(userSubscriptions).where(eq(userSubscriptions.userId, user.id)),
        ).toHaveLength(1);
      });

      it('records an invoice once even when Stripe reports it under two different events', async () => {
        const cusId = uid('cus');
        const user = await userWith(undefined, cusId);
        const invoice = { id: uid('in'), customer: cusId, amount_paid: 999, currency: 'usd' };

        await deliver(event('invoice.payment_succeeded', invoice));
        await deliver(event('invoice.payment_succeeded', invoice));

        expect(await invoicesOf(user.id)).toHaveLength(1);
      });
    });

    describe('customer.subscription.updated', () => {
      it('moves the user to the new plan, period and cancellation state', async () => {
        const subId = uid('sub');
        const user = await userWith({
          plan: 'pro',
          stripeSubscriptionId: subId,
          stripePriceId: 'price_pro_monthly',
        });

        await deliver(
          event(
            'customer.subscription.updated',
            stripeSubscription({
              id: subId,
              cancel_at_period_end: true,
              items: {
                data: [
                  {
                    current_period_start: PERIOD_START,
                    current_period_end: PERIOD_END,
                    price: { id: 'price_premium_monthly' },
                  },
                ],
              },
            }),
          ),
        );

        expect(await subOf(user.id)).toMatchObject({
          plan: 'premium',
          stripePriceId: 'price_premium_monthly',
          cancelAtPeriodEnd: 1,
          currentPeriodEnd: '2026-02-01T00:00:00.000Z',
        });
      });

      it.each([
        ['active', 'active'],
        ['trialing', 'trialing'],
        ['past_due', 'past_due'],
        ['unpaid', 'past_due'],
        ['incomplete', 'past_due'],
        ['incomplete_expired', 'canceled'],
        ['canceled', 'canceled'],
        ['paused', 'canceled'],
      ])('stores Stripe status %s as %s', async (stripeStatus, stored) => {
        const subId = uid('sub');
        const user = await userWith({ plan: 'pro', stripeSubscriptionId: subId });

        await deliver(
          event(
            'customer.subscription.updated',
            stripeSubscription({ id: subId, status: stripeStatus }),
          ),
        );

        expect((await subOf(user.id))!.status).toBe(stored);
      });

      it('refuses an unknown Stripe status rather than guessing an entitlement', async () => {
        const subId = uid('sub');
        const user = await userWith({ plan: 'pro', stripeSubscriptionId: subId });

        await expect(
          deliver(
            event(
              'customer.subscription.updated',
              stripeSubscription({ id: subId, status: 'brand_new' }),
            ),
          ),
        ).rejects.toThrow('Unknown Stripe subscription status');

        expect((await subOf(user.id))!.status).toBe('active');
      });

      it('uses the earliest period end when a subscription has several items', async () => {
        const subId = uid('sub');
        const user = await userWith({ plan: 'pro', stripeSubscriptionId: subId });

        await deliver(
          event(
            'customer.subscription.updated',
            stripeSubscription({
              id: subId,
              items: {
                data: [
                  {
                    current_period_start: PERIOD_START,
                    current_period_end: PERIOD_END + 86400,
                    price: { id: 'price_pro_monthly' },
                  },
                  {
                    current_period_start: PERIOD_START,
                    current_period_end: PERIOD_END,
                    price: { id: 'price_pro_monthly' },
                  },
                ],
              },
            }),
          ),
        );

        expect((await subOf(user.id))!.currentPeriodEnd).toBe('2026-02-01T00:00:00.000Z');
      });

      it('ignores a subscription we have no record of', async () => {
        const e = event('customer.subscription.updated', stripeSubscription({ id: uid('sub') }));
        await expect(deliver(e)).resolves.toEqual({ received: true });
      });
    });

    describe('customer.subscription.deleted', () => {
      it('drops the user to the free plan and forgets the Stripe subscription', async () => {
        const subId = uid('sub');
        const user = await userWith({
          plan: 'premium',
          stripeSubscriptionId: subId,
          stripePriceId: 'price_premium_monthly',
          cancelAtPeriodEnd: 1,
        });

        await deliver(event('customer.subscription.deleted', { id: subId }));

        expect(await subOf(user.id)).toMatchObject({
          plan: 'free',
          planId: await planId('free'),
          status: 'canceled',
          stripeSubscriptionId: null,
          stripePriceId: null,
          cancelAtPeriodEnd: 0,
        });
      });

      it('leaves other users alone and ignores an unknown subscription', async () => {
        const other = await userWith({ plan: 'pro', stripeSubscriptionId: uid('sub') });

        await deliver(event('customer.subscription.deleted', { id: uid('sub') }));

        expect(await subOf(other.id)).toMatchObject({ plan: 'pro', status: 'active' });
      });
    });

    describe('invoice.payment_succeeded', () => {
      it('records a paid invoice for the customer with the exact amount', async () => {
        const cusId = uid('cus');
        const user = await userWith(undefined, cusId);
        const invoiceId = uid('in');

        await deliver(
          event('invoice.payment_succeeded', {
            id: invoiceId,
            customer: cusId,
            amount_paid: 999,
            currency: 'eur',
            hosted_invoice_url: 'https://stripe.test/in',
            lines: { data: [{ description: 'Pro monthly' }] },
          }),
        );

        const [row] = await invoicesOf(user.id);
        expect(row).toMatchObject({
          stripeInvoiceId: invoiceId,
          currency: 'eur',
          status: 'paid',
          description: 'Pro monthly',
          invoiceUrl: 'https://stripe.test/in',
        });
        expect(Number(row!.amount)).toBe(9.99);
        expect(row!.paidAt).toBeInstanceOf(Date);
      });

      it('converts every cent amount to the exact decimal amount', async () => {
        const cusId = uid('cus');
        const user = await userWith(undefined, cusId);
        const cents = [0, 1, 7, 99, 100, 999, 1999, 29999, 123456, 99999999];

        for (const c of cents) {
          await deliver(
            event('invoice.payment_succeeded', { id: uid('in'), customer: cusId, amount_paid: c }),
          );
        }

        const stored = (await invoicesOf(user.id)).map((i) => Number(i.amount) * 100);
        expect(stored.map(Math.round).sort((a, b) => a - b)).toEqual(
          [...cents].sort((a, b) => a - b),
        );
      });

      it('finds the customer through a legacy subscription row, and also accepts an expanded customer object', async () => {
        const cusId = uid('cus');
        const user = await userWith({ plan: 'pro', stripeCustomerId: cusId });

        await deliver(
          event('invoice.payment_succeeded', {
            id: uid('in'),
            customer: { id: cusId },
            amount_paid: 500,
          }),
        );

        expect(await invoicesOf(user.id)).toHaveLength(1);
      });

      it('records nothing for a customer we do not know', async () => {
        const invoiceId = uid('in');

        await deliver(
          event('invoice.payment_succeeded', {
            id: invoiceId,
            customer: uid('cus'),
            amount_paid: 500,
          }),
        );

        expect(
          await t.db.select().from(invoices).where(eq(invoices.stripeInvoiceId, invoiceId)),
        ).toEqual([]);
      });
    });

    describe('invoice.payment_failed', () => {
      it('marks the subscription past due and records an open invoice', async () => {
        const cusId = uid('cus');
        const user = await userWith({ plan: 'pro', stripeCustomerId: cusId });
        const invoiceId = uid('in');

        await deliver(
          event('invoice.payment_failed', { id: invoiceId, customer: cusId, amount_due: 1999 }),
        );

        expect((await subOf(user.id))!.status).toBe('past_due');
        const [row] = await invoicesOf(user.id);
        expect(row).toMatchObject({
          stripeInvoiceId: invoiceId,
          status: 'open',
          description: 'Failed payment',
        });
        expect(Number(row!.amount)).toBe(19.99);
        expect((await service.getSubscription(user.id)).planName).toBe('free');
      });

      it('ignores a customer without a subscription', async () => {
        const invoiceId = uid('in');
        await deliver(
          event('invoice.payment_failed', { id: invoiceId, customer: uid('cus'), amount_due: 100 }),
        );
        expect(
          await t.db.select().from(invoices).where(eq(invoices.stripeInvoiceId, invoiceId)),
        ).toEqual([]);
      });
    });

    describe('other events', () => {
      it('accepts a trial ending notice without changing the subscription', async () => {
        const subId = uid('sub');
        const user = await userWith({
          plan: 'pro',
          status: 'trialing',
          stripeSubscriptionId: subId,
        });

        await deliver(event('customer.subscription.trial_will_end', { id: subId }));

        expect(await subOf(user.id)).toMatchObject({ plan: 'pro', status: 'trialing' });
      });

      it('accepts an event type it does not handle and still claims it', async () => {
        const e = event('charge.refunded', {});
        await expect(deliver(e)).resolves.toEqual({ received: true });
        expect(await claimed(e.id)).toBe(1);
      });
    });
  });
});
