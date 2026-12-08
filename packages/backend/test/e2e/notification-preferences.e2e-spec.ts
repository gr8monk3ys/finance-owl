import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import {
  createE2EApp,
  closeE2EApp,
  generateAccessToken,
  TEST_USER,
  type E2ETestContext,
} from './setup';

describe('Notification preferences E2E - /notifications/preferences', () => {
  let ctx: E2ETestContext;
  let server: Parameters<typeof request>[0];
  let token: string;

  const savedPreferences = {
    emailBillReminders: true,
    emailBudgetAlerts: false,
    emailAnomalies: true,
    emailWeeklyDigest: false,
    billReminderDaysBefore: 5,
  };

  beforeAll(async () => {
    ctx = await createE2EApp();
    server = ctx.app.getHttpServer();
    token = generateAccessToken(ctx.jwtService);
  });

  afterAll(async () => {
    await closeE2EApp(ctx);
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /notifications/preferences', () => {
    it("returns the authenticated user's preferences", async () => {
      ctx.mockNotificationsService.getPreferences.mockResolvedValue(savedPreferences);

      const res = await request(server)
        .get('/notifications/preferences')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body).toEqual(savedPreferences);
      expect(ctx.mockNotificationsService.getPreferences).toHaveBeenCalledWith(TEST_USER.id);
    });

    it('rejects an unauthenticated request', async () => {
      await request(server).get('/notifications/preferences').expect(401);
      expect(ctx.mockNotificationsService.getPreferences).not.toHaveBeenCalled();
    });
  });

  describe('PUT /notifications/preferences', () => {
    it('saves the body the settings page sends', async () => {
      ctx.mockNotificationsService.updatePreferences.mockResolvedValue(savedPreferences);

      const res = await request(server)
        .put('/notifications/preferences')
        .set('Authorization', `Bearer ${token}`)
        .send(savedPreferences)
        .expect(200);

      expect(res.body).toEqual(savedPreferences);
      expect(ctx.mockNotificationsService.updatePreferences).toHaveBeenCalledWith(
        TEST_USER.id,
        savedPreferences,
      );
    });

    it('accepts a partial update', async () => {
      ctx.mockNotificationsService.updatePreferences.mockResolvedValue(savedPreferences);

      await request(server)
        .put('/notifications/preferences')
        .set('Authorization', `Bearer ${token}`)
        .send({ emailWeeklyDigest: false })
        .expect(200);

      expect(ctx.mockNotificationsService.updatePreferences).toHaveBeenCalledWith(TEST_USER.id, {
        emailWeeklyDigest: false,
      });
    });

    it.each([
      ['a zero-day window', { billReminderDaysBefore: 0 }],
      ['a window past 30 days', { billReminderDaysBefore: 31 }],
      ['a fractional window', { billReminderDaysBefore: 2.5 }],
      ['a string toggle', { emailBudgetAlerts: 'on' }],
      ['an unknown field', { emailMarketing: true }],
    ])('rejects %s with 400', async (_label, body) => {
      await request(server)
        .put('/notifications/preferences')
        .set('Authorization', `Bearer ${token}`)
        .send(body)
        .expect(400);

      expect(ctx.mockNotificationsService.updatePreferences).not.toHaveBeenCalled();
    });
  });
});
