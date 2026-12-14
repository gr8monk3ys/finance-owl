import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { validate } from '../../config/env.validation';
import {
  PLAN_FEATURES,
  FEATURE_PLAN_MAP,
  PLANS,
  canAccessFeature,
  isAtLeastPlan,
  getRequiredPlan,
  getAllPlans,
  getPlanLimits,
} from '@finance-owl/shared';

describe('plan catalog', () => {
  // ---------------------------------------------------------------------------
  // plans.ts helper functions
  // ---------------------------------------------------------------------------
  describe('plans.ts helpers', () => {
    it('canAccessFeature returns true for features in the plan', () => {
      expect(canAccessFeature('free', 'basic_budgets')).toBe(true);
      expect(canAccessFeature('pro', 'investment_tracking')).toBe(true);
      expect(canAccessFeature('premium', 'household_sharing')).toBe(true);
    });

    it('canAccessFeature returns false for features not in the plan', () => {
      expect(canAccessFeature('free', 'investment_tracking')).toBe(false);
      expect(canAccessFeature('free', 'household_sharing')).toBe(false);
      expect(canAccessFeature('pro', 'household_sharing')).toBe(false);
    });

    it('isAtLeastPlan compares tiers correctly', () => {
      expect(isAtLeastPlan('premium', 'pro')).toBe(true);
      expect(isAtLeastPlan('premium', 'free')).toBe(true);
      expect(isAtLeastPlan('pro', 'pro')).toBe(true);
      expect(isAtLeastPlan('pro', 'premium')).toBe(false);
      expect(isAtLeastPlan('free', 'pro')).toBe(false);
    });

    it('getRequiredPlan returns correct minimum plan', () => {
      expect(getRequiredPlan('basic_budgets')).toBe('free');
      expect(getRequiredPlan('investment_tracking')).toBe('pro');
      expect(getRequiredPlan('household_sharing')).toBe('premium');
    });

    it('getAllPlans returns all three plans in order', () => {
      const plans = getAllPlans();
      expect(plans).toHaveLength(3);
      expect(plans[0]?.name).toBe('free');
      expect(plans[1]?.name).toBe('pro');
      expect(plans[2]?.name).toBe('premium');
    });

    it('getPlanLimits returns correct limits per tier', () => {
      const freeLimits = getPlanLimits('free');
      expect(freeLimits.maxLinkedAccounts).toBe(2);
      expect(freeLimits.aiChatMessagesPerDay).toBe(5);
      expect(freeLimits.csvExport).toBe(false);

      const proLimits = getPlanLimits('pro');
      expect(proLimits.maxLinkedAccounts).toBe(-1);
      expect(proLimits.aiChatMessagesPerDay).toBe(-1);
      expect(proLimits.csvExport).toBe(true);
      expect(proLimits.householdMembers).toBe(0);

      const premiumLimits = getPlanLimits('premium');
      expect(premiumLimits.householdMembers).toBe(10);
      expect(premiumLimits.apiRequestsPerMinute).toBe(300);
    });
  });

  // ---------------------------------------------------------------------------
  // PLAN_FEATURES constants
  // ---------------------------------------------------------------------------
  describe('PLAN_FEATURES', () => {
    it('should define features for all three tiers', () => {
      expect(PLAN_FEATURES.free).toBeDefined();
      expect(PLAN_FEATURES.pro).toBeDefined();
      expect(PLAN_FEATURES.premium).toBeDefined();
    });

    it('should include all free features (or upgraded versions) in pro', () => {
      for (const feature of PLAN_FEATURES.free) {
        if (feature === 'ai_chat_limited') {
          expect(PLAN_FEATURES.pro).toContain('ai_chat_unlimited');
        } else if (feature === 'linked_accounts_2') {
          expect(PLAN_FEATURES.pro).toContain('linked_accounts_unlimited');
        } else {
          expect(PLAN_FEATURES.pro).toContain(feature);
        }
      }
    });

    it('should include all pro features in premium', () => {
      for (const feature of PLAN_FEATURES.pro) {
        expect(PLAN_FEATURES.premium).toContain(feature);
      }
    });

    it('should have premium-exclusive features', () => {
      expect(PLAN_FEATURES.premium).toContain('household_sharing');
      expect(PLAN_FEATURES.premium).toContain('family_budgets');
      expect(PLAN_FEATURES.premium).toContain('shared_goals');
      expect(PLAN_FEATURES.premium).toContain('advisor_sharing');
      expect(PLAN_FEATURES.pro).not.toContain('household_sharing');
    });

    it('should have pro features not in free', () => {
      expect(PLAN_FEATURES.pro).toContain('subscription_tracking');
      expect(PLAN_FEATURES.pro).toContain('bill_negotiation');
      expect(PLAN_FEATURES.pro).toContain('smart_savings');
      expect(PLAN_FEATURES.pro).toContain('investment_tracking');
      expect(PLAN_FEATURES.pro).toContain('reports');
      expect(PLAN_FEATURES.free).not.toContain('subscription_tracking');
      expect(PLAN_FEATURES.free).not.toContain('investment_tracking');
    });
  });

  // ---------------------------------------------------------------------------
  // FEATURE_PLAN_MAP
  // ---------------------------------------------------------------------------
  describe('FEATURE_PLAN_MAP', () => {
    it('should map free features to free tier', () => {
      expect(FEATURE_PLAN_MAP['basic_budgets']).toBe('free');
      expect(FEATURE_PLAN_MAP['manual_accounts']).toBe('free');
      expect(FEATURE_PLAN_MAP['basic_analytics']).toBe('free');
    });

    it('should map pro features to pro tier', () => {
      expect(FEATURE_PLAN_MAP['subscription_tracking']).toBe('pro');
      expect(FEATURE_PLAN_MAP['bill_negotiation']).toBe('pro');
      expect(FEATURE_PLAN_MAP['smart_savings']).toBe('pro');
      expect(FEATURE_PLAN_MAP['investment_tracking']).toBe('pro');
      expect(FEATURE_PLAN_MAP['reports']).toBe('pro');
    });

    it('should map premium features to premium tier', () => {
      expect(FEATURE_PLAN_MAP['household_sharing']).toBe('premium');
      expect(FEATURE_PLAN_MAP['family_budgets']).toBe('premium');
      expect(FEATURE_PLAN_MAP['shared_goals']).toBe('premium');
      expect(FEATURE_PLAN_MAP['advisor_sharing']).toBe('premium');
    });
  });

  // ---------------------------------------------------------------------------
  // Plan pricing
  // ---------------------------------------------------------------------------
  describe('Plan pricing', () => {
    it('Free plan should be $0', () => {
      expect(PLANS.free.monthlyPrice).toBe(0);
      expect(PLANS.free.yearlyPrice).toBe(0);
    });

    it('Pro plan should be $9.99/mo', () => {
      expect(PLANS.pro.monthlyPrice).toBe(9.99);
      expect(PLANS.pro.yearlyPrice).toBe(99.99);
    });

    it('Premium plan should be $19.99/mo', () => {
      expect(PLANS.premium.monthlyPrice).toBe(19.99);
      expect(PLANS.premium.yearlyPrice).toBe(199.99);
    });
  });

  // ---------------------------------------------------------------------------
});

// -----------------------------------------------------------------------------
// Startup validation of the Stripe configuration
// -----------------------------------------------------------------------------
describe('Stripe environment validation', () => {
  const baseEnv = {
    JWT_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    ENCRYPTION_KEY: 'a'.repeat(64),
    ENCRYPTION_MASTER_SECRET: 'c'.repeat(32),
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/finance_owl',
    FRONTEND_URL: 'http://localhost:3000',
    REDIS_URL: 'redis://localhost:6379',
  };

  const stripeEnv = {
    STRIPE_SECRET_KEY: 'sk_test_123',
    STRIPE_WEBHOOK_SECRET: 'whsec_123',
    STRIPE_PRICE_PRO_MONTHLY: 'price_pro_monthly',
    STRIPE_PRICE_PRO_YEARLY: 'price_pro_yearly',
    STRIPE_PRICE_PREMIUM_MONTHLY: 'price_premium_monthly',
    STRIPE_PRICE_PREMIUM_YEARLY: 'price_premium_yearly',
  };

  it('accepts an environment with billing switched off entirely', () => {
    expect(() => validate({ ...baseEnv })).not.toThrow();
  });

  it('accepts a fully configured Stripe environment', () => {
    expect(() => validate({ ...baseEnv, ...stripeEnv })).not.toThrow();
  });

  it('rejects a Stripe key without the price IDs it needs to map plans', () => {
    expect(() => validate({ ...baseEnv, STRIPE_SECRET_KEY: 'sk_test_123' })).toThrow(
      /STRIPE_PRICE_PRO_MONTHLY is required/,
    );
  });

  it('rejects a Stripe key without a webhook secret', () => {
    const { STRIPE_WEBHOOK_SECRET: _omitted, ...withoutWebhookSecret } = stripeEnv;
    expect(() => validate({ ...baseEnv, ...withoutWebhookSecret })).toThrow(
      /STRIPE_WEBHOOK_SECRET is required/,
    );
  });

  it('rejects a price ID that is not a Stripe price ID', () => {
    expect(() =>
      validate({ ...baseEnv, ...stripeEnv, STRIPE_PRICE_PRO_YEARLY: 'prod_oops' }),
    ).toThrow(/must be a Stripe price ID/);
  });

  it('rejects the same price ID mapped to two plans', () => {
    expect(() =>
      validate({ ...baseEnv, ...stripeEnv, STRIPE_PRICE_PREMIUM_MONTHLY: 'price_pro_monthly' }),
    ).toThrow(/same Stripe price ID/);
  });
});
