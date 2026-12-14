import { NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import {
  NotificationSeverity,
  NotificationsService,
  NotificationType,
  type NotificationEvent,
} from './notifications.service';

describe('NotificationsService against Postgres', () => {
  let t: TestDatabase;
  let service: NotificationsService;
  let make: ReturnType<typeof fixtures>;

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new NotificationsService(t.db);
  });
  afterAll(() => t.close());

  const notify = (userId: string, title = 'Test') =>
    service.createNotification(userId, NotificationType.SYSTEM, title, 'Body');

  describe('createNotification', () => {
    it('stores an unread notification with default severity and no action url', async () => {
      const user = await make.user();

      const created = await service.createNotification(
        user.id,
        NotificationType.SYSTEM,
        'Test Notification',
        'This is a test',
      );

      expect(created).toMatchObject({
        userId: user.id,
        type: 'system',
        severity: 'info',
        title: 'Test Notification',
        body: 'This is a test',
        actionUrl: null,
        read: false,
        deleted: false,
      });
      expect(await service.getUserNotifications(user.id)).toMatchObject({
        total: 1,
        items: [{ id: created.id }],
      });
    });

    it('keeps a custom severity and action url', async () => {
      const user = await make.user();

      const created = await service.createNotification(
        user.id,
        NotificationType.SECURITY_ALERT,
        'Security Alert',
        'Suspicious login',
        NotificationSeverity.CRITICAL,
        '/settings',
      );

      expect(created).toMatchObject({
        type: 'security_alert',
        severity: 'critical',
        actionUrl: '/settings',
      });
    });

    it('pushes the stored row to the real-time stream', async () => {
      const user = await make.user();
      const events: NotificationEvent[] = [];
      const sub = service.notificationStream$.subscribe((e) => events.push(e));

      const created = await notify(user.id);
      sub.unsubscribe();

      expect(events).toEqual([{ userId: user.id, notification: created }]);
    });
  });

  describe('getUserNotifications', () => {
    it('returns the newest first, paged, with the total, and only the user’s own', async () => {
      const user = await make.user();
      const other = await make.user();
      for (const title of ['first', 'second', 'third']) {
        await notify(user.id, title);
      }
      await notify(other.id, 'not mine');

      const page = await service.getUserNotifications(user.id, { limit: 2, offset: 1 });

      expect(page).toMatchObject({ total: 3, limit: 2, offset: 1 });
      expect(page.items.map((n) => n.title)).toEqual(['second', 'first']);
      expect((await service.getUserNotifications(user.id)).items.map((n) => n.title)).toEqual([
        'third',
        'second',
        'first',
      ]);
    });

    it('lists only unread notifications when asked, and never deleted ones', async () => {
      const user = await make.user();
      const read = await notify(user.id, 'read');
      await notify(user.id, 'unread');
      const deleted = await notify(user.id, 'deleted');
      await service.markAsRead(user.id, read.id);
      await service.deleteNotification(user.id, deleted.id);

      const unread = await service.getUserNotifications(user.id, { unreadOnly: true });
      const all = await service.getUserNotifications(user.id);

      expect(unread.items.map((n) => n.title)).toEqual(['unread']);
      expect(unread.total).toBe(1);
      expect(all.items.map((n) => n.title).sort()).toEqual(['read', 'unread']);
      expect(all.total).toBe(2);
    });

    it('returns an empty page for a user with no notifications', async () => {
      const user = await make.user();

      expect(await service.getUserNotifications(user.id)).toEqual({
        items: [],
        total: 0,
        limit: 20,
        offset: 0,
      });
    });
  });

  describe('markAsRead', () => {
    it('marks an unread notification read and stamps when', async () => {
      const user = await make.user();
      const created = await notify(user.id);

      const updated = await service.markAsRead(user.id, created.id);

      expect(updated).toMatchObject({ id: created.id, read: true });
      expect(updated?.readAt).toBeInstanceOf(Date);
    });

    it('leaves an already-read notification untouched', async () => {
      const user = await make.user();
      const created = await notify(user.id);
      const first = await service.markAsRead(user.id, created.id);

      const second = await service.markAsRead(user.id, created.id);

      expect(second?.readAt).toEqual(first?.readAt);
    });

    it('throws NotFound for a missing notification or another user’s', async () => {
      const user = await make.user();
      const other = await make.user();
      const theirs = await notify(other.id);

      await expect(service.markAsRead(user.id, 'non-existent')).rejects.toThrow(NotFoundException);
      await expect(service.markAsRead(user.id, theirs.id)).rejects.toThrow(NotFoundException);
      expect(await service.getUnreadCount(other.id)).toEqual({ count: 1 });
    });
  });

  describe('markAllAsRead', () => {
    it('reads every unread notification of the user and reports how many', async () => {
      const user = await make.user();
      const other = await make.user();
      await notify(user.id);
      await notify(user.id);
      const gone = await notify(user.id);
      await service.deleteNotification(user.id, gone.id);
      await notify(other.id);

      expect(await service.markAllAsRead(user.id)).toEqual({ updated: 2 });
      expect(await service.getUnreadCount(user.id)).toEqual({ count: 0 });
      expect(await service.getUnreadCount(other.id)).toEqual({ count: 1 });
      expect(await service.markAllAsRead(user.id)).toEqual({ updated: 0 });
    });
  });

  describe('deleteNotification', () => {
    it('soft-deletes: hidden from the list and the unread count, then not found', async () => {
      const user = await make.user();
      const created = await notify(user.id);

      await service.deleteNotification(user.id, created.id);

      expect((await service.getUserNotifications(user.id)).items).toEqual([]);
      expect(await service.getUnreadCount(user.id)).toEqual({ count: 0 });
      await expect(service.deleteNotification(user.id, created.id)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('does not let another user delete it', async () => {
      const user = await make.user();
      const other = await make.user();
      const created = await notify(user.id);

      await expect(service.deleteNotification(other.id, created.id)).rejects.toThrow(
        NotFoundException,
      );
      expect(await service.getUnreadCount(user.id)).toEqual({ count: 1 });
    });
  });

  describe('getUnreadCount', () => {
    it('counts only the user’s unread, undeleted notifications', async () => {
      const user = await make.user();
      expect(await service.getUnreadCount(user.id)).toEqual({ count: 0 });

      await notify(user.id);
      const read = await notify(user.id);
      await service.markAsRead(user.id, read.id);

      expect(await service.getUnreadCount(user.id)).toEqual({ count: 1 });
    });
  });

  describe('preferences', () => {
    it('defaults to everything on for a user who never saved any', async () => {
      const user = await make.user();

      expect(await service.getPreferences(user.id)).toMatchObject({
        emailBillReminders: true,
        emailBudgetAlerts: true,
        emailAnomalies: true,
        emailWeeklyDigest: true,
      });
    });

    it('saves a partial update, keeps the rest, and updates in place on the second save', async () => {
      const user = await make.user();

      const first = await service.updatePreferences(user.id, {
        emailWeeklyDigest: false,
        billReminderDaysBefore: 5,
      });
      const second = await service.updatePreferences(user.id, { emailAnomalies: false });

      expect(first).toMatchObject({ emailWeeklyDigest: false, billReminderDaysBefore: 5 });
      expect(second).toMatchObject({
        emailWeeklyDigest: false,
        emailAnomalies: false,
        emailBillReminders: true,
        billReminderDaysBefore: 5,
      });
      expect(await service.getPreferences(user.id)).toEqual(second);
    });
  });
});
