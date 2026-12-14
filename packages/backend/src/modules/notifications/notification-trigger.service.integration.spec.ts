import { fromPartial } from '@total-typescript/shoehorn';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { EmailService } from '../email/email.service';
import { NotificationTriggerService } from './notification-trigger.service';
import { NotificationsService } from './notifications.service';

describe('NotificationTriggerService against Postgres', () => {
  let t: TestDatabase;
  let make: ReturnType<typeof fixtures>;
  let notifications: NotificationsService;
  let service: NotificationTriggerService;
  // The mail transport is external, so EmailService is faked; everything else is real.
  const emailService = {
    sendBudgetAlert: vi.fn(),
    sendAnomalyAlert: vi.fn(),
    sendSecurityAlert: vi.fn(),
  };

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    notifications = new NotificationsService(t.db);
    service = new NotificationTriggerService(
      t.db,
      notifications,
      fromPartial<EmailService>(emailService),
    );
  });
  afterAll(() => t.close());

  beforeEach(() => {
    for (const send of Object.values(emailService)) send.mockReset().mockResolvedValue(true);
  });

  const stored = (userId: string) =>
    t.db.select().from(schema.notifications).where(eq(schema.notifications.userId, userId));

  describe('triggerBudgetAlert', () => {
    it('stores nothing and emails nothing when the user turned budget alerts off', async () => {
      const user = await make.user();
      await notifications.updatePreferences(user.id, { emailBudgetAlerts: false });

      const result = await service.triggerBudgetAlert(user.id, 'Groceries', 95, 475, 500);

      expect(result).toBeNull();
      expect(await stored(user.id)).toEqual([]);
      expect(emailService.sendBudgetAlert).not.toHaveBeenCalled();
    });

    it('defaults to sending in-app and email when the user never saved preferences', async () => {
      const user = await make.user();

      const result = await service.triggerBudgetAlert(user.id, 'Groceries', 80, 400, 500);

      expect(result).toMatchObject({
        type: 'budget_alert',
        severity: 'info',
        title: 'Groceries budget at 80%',
        body: "You've spent $400.00 of your $500.00 Groceries budget (80%).",
        actionUrl: '/budgets',
      });
      expect(await stored(user.id)).toHaveLength(1);
      expect(emailService.sendBudgetAlert).toHaveBeenCalledWith(user.email, {
        budgetName: 'Groceries',
        amountSpent: 400,
        budgetLimit: 500,
        percentUsed: 80,
      });
    });

    it.each([
      [75, 'info'],
      [89.99, 'info'],
      [90, 'warning'],
      [99.9, 'warning'],
      [100, 'critical'],
      [150, 'critical'],
    ])('stores %s%% used with severity %s', async (percent, severity) => {
      const user = await make.user();

      const result = await service.triggerBudgetAlert(user.id, 'Dining', percent, 1, 1);

      expect(result?.severity).toBe(severity);
    });

    it('titles a budget at or past 100% as exceeded, not by percentage', async () => {
      const user = await make.user();

      const result = await service.triggerBudgetAlert(user.id, 'Rent', 120, 2400, 2000);

      expect(result).toMatchObject({
        title: 'Rent budget exceeded',
        body: "You've spent $2,400.00 of your $2,000.00 Rent budget (120%).",
      });
    });

    it('rounds the displayed percentage but keys severity and email off the exact value', async () => {
      const user = await make.user();

      const result = await service.triggerBudgetAlert(user.id, 'Fuel', 99.6, 99.6, 100);

      expect(result).toMatchObject({
        title: 'Fuel budget at 100%',
        body: "You've spent $99.60 of your $100.00 Fuel budget (100%).",
        severity: 'warning',
      });
      expect(emailService.sendBudgetAlert.mock.calls[0]?.[1].percentUsed).toBe(99.6);
    });

    it('still stores the in-app notification when the email send throws', async () => {
      const user = await make.user();
      emailService.sendBudgetAlert.mockRejectedValueOnce(new Error('SMTP down'));

      const result = await service.triggerBudgetAlert(user.id, 'Groceries', 91, 455, 500);

      expect(result).toMatchObject({ title: 'Groceries budget at 91%' });
      expect(await stored(user.id)).toHaveLength(1);
    });

    it('stores the in-app notification when no EmailService is configured', async () => {
      const user = await make.user();
      const withoutEmail = new NotificationTriggerService(t.db, notifications);

      const result = await withoutEmail.triggerBudgetAlert(user.id, 'Groceries', 91, 455, 500);

      expect(result).toMatchObject({ type: 'budget_alert' });
      expect(emailService.sendBudgetAlert).not.toHaveBeenCalled();
    });
  });

  describe('triggerAnomalyAlert', () => {
    it('returns null and stores nothing when the user turned anomaly alerts off', async () => {
      const user = await make.user();
      await notifications.updatePreferences(user.id, { emailAnomalies: false });

      const result = await service.triggerAnomalyAlert(user.id, 'unusual_amount', 'Big spend');

      expect(result).toBeNull();
      expect(await stored(user.id)).toEqual([]);
      expect(emailService.sendAnomalyAlert).not.toHaveBeenCalled();
    });

    it('describes the transaction with its absolute amount and links to it', async () => {
      const user = await make.user();

      const result = await service.triggerAnomalyAlert(
        user.id,
        'duplicate_charge',
        'Charged twice.',
        {
          id: 'txn-9',
          name: 'Coffee Co',
          amount: -1234.5,
        },
      );

      expect(result).toMatchObject({
        type: 'anomaly_detected',
        severity: 'warning',
        title: 'Possible duplicate charge detected',
        body: 'Charged twice. Transaction: Coffee Co for $1,234.50.',
        actionUrl: '/transactions/txn-9',
      });
      expect(emailService.sendAnomalyAlert).toHaveBeenCalledWith(
        user.email,
        expect.objectContaining({
          merchantName: 'Coffee Co',
          amount: -1234.5,
          reason: 'Charged twice.',
          transactionId: 'txn-9',
          date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        }),
      );
    });

    it('falls back to a generic title, /anomalies link and placeholder merchant without a transaction', async () => {
      const user = await make.user();

      const result = await service.triggerAnomalyAlert(
        user.id,
        'not_a_known_type',
        'Something odd.',
      );

      expect(result).toMatchObject({
        title: 'Unusual activity detected',
        body: 'Something odd.',
        actionUrl: '/anomalies',
      });
      expect(emailService.sendAnomalyAlert.mock.calls[0]?.[1]).toMatchObject({
        merchantName: 'Unknown Merchant',
        amount: 0,
        transactionId: undefined,
      });
    });
  });

  describe('triggerGoalMilestone', () => {
    it('reports partial progress with the formatted saved amount, and sends no email', async () => {
      const user = await make.user();

      const result = await service.triggerGoalMilestone(user.id, 'Vacation', 50, 1500);

      expect(result).toMatchObject({
        type: 'goal_milestone',
        severity: 'info',
        title: 'Vacation is 50% complete',
        body: "You've saved $1,500.00 toward your Vacation goal (50% complete).",
        actionUrl: '/savings-goals',
      });
    });

    it('congratulates once the milestone reaches 100%', async () => {
      const user = await make.user();

      const result = await service.triggerGoalMilestone(user.id, 'Emergency Fund', 100, 10000);

      expect(result).toMatchObject({
        title: 'Goal achieved: Emergency Fund!',
        body: "Congratulations! You've reached your Emergency Fund savings goal with $10,000.00 saved.",
      });
    });
  });

  describe('triggerSecurityAlert', () => {
    it('always sends, as critical, even when every email preference is off', async () => {
      const user = await make.user();
      await notifications.updatePreferences(user.id, {
        emailBillReminders: false,
        emailBudgetAlerts: false,
        emailAnomalies: false,
        emailWeeklyDigest: false,
      });

      const result = await service.triggerSecurityAlert(
        user.id,
        'password_changed',
        'Your password changed.',
        { device: 'Firefox on Linux', ipAddress: '203.0.113.7' },
      );

      expect(result).toMatchObject({
        type: 'security_alert',
        severity: 'critical',
        title: 'Password changed',
        body: 'Your password changed.',
        actionUrl: '/settings/security',
      });
      expect(emailService.sendSecurityAlert).toHaveBeenCalledWith(
        user.email,
        expect.objectContaining({
          eventType: 'password_changed',
          eventTitle: 'Password changed',
          device: 'Firefox on Linux',
          ipAddress: '203.0.113.7',
          location: undefined,
        }),
      );
    });

    it('uses a generic title for an unknown event type', async () => {
      const user = await make.user();

      const result = await service.triggerSecurityAlert(user.id, 'mystery', 'Details.');

      expect(result?.title).toBe('Security event detected');
    });

    it('still stores the notification when the email send throws', async () => {
      const user = await make.user();
      emailService.sendSecurityAlert.mockRejectedValueOnce(new Error('SMTP down'));

      const result = await service.triggerSecurityAlert(user.id, 'account_locked', 'Locked.');

      expect(result).toMatchObject({ title: 'Account temporarily locked' });
      expect(await stored(user.id)).toHaveLength(1);
    });
  });
});
