import { describe, it, expect } from 'vitest';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  toNotificationPreferences,
  toPreferenceColumns,
  type NotificationPreferences,
} from './notification-preferences';

const TOGGLES = [
  'emailBillReminders',
  'emailBudgetAlerts',
  'emailAnomalies',
  'emailWeeklyDigest',
] as const;

/** Every combination of the four toggles, crossed with every allowed window. */
function allPreferences(): NotificationPreferences[] {
  const out: NotificationPreferences[] = [];
  for (let mask = 0; mask < 1 << TOGGLES.length; mask++) {
    for (let days = 1; days <= 30; days++) {
      out.push({
        emailBillReminders: Boolean(mask & 1),
        emailBudgetAlerts: Boolean(mask & 2),
        emailAnomalies: Boolean(mask & 4),
        emailWeeklyDigest: Boolean(mask & 8),
        billReminderDaysBefore: days,
      });
    }
  }
  return out;
}

describe('notification preferences mapping', () => {
  it('returns the column defaults when the user has no row yet', () => {
    expect(toNotificationPreferences(null)).toEqual({
      emailBillReminders: true,
      emailBudgetAlerts: true,
      emailAnomalies: true,
      emailWeeklyDigest: true,
      billReminderDaysBefore: 3,
    });
    expect(toNotificationPreferences(undefined)).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });

  it('reads the integer-as-boolean columns as booleans', () => {
    expect(
      toNotificationPreferences({
        emailBillReminders: 0,
        emailBudgetAlerts: 1,
        emailAnomalies: 0,
        emailWeeklyDigest: 1,
        billReminderDaysBefore: 5,
      }),
    ).toEqual({
      emailBillReminders: false,
      emailBudgetAlerts: true,
      emailAnomalies: false,
      emailWeeklyDigest: true,
      billReminderDaysBefore: 5,
    });
  });

  it('round-trips every preference combination through the stored columns', () => {
    for (const prefs of allPreferences()) {
      const columns = toPreferenceColumns(prefs);
      for (const toggle of TOGGLES) {
        expect([0, 1]).toContain(columns[toggle]);
      }
      expect(toNotificationPreferences({ ...DEFAULT_COLUMNS, ...columns })).toEqual(prefs);
    }
  });

  it('writes only the fields present in a partial update', () => {
    expect(toPreferenceColumns({ emailWeeklyDigest: false })).toEqual({ emailWeeklyDigest: 0 });
    expect(toPreferenceColumns({ billReminderDaysBefore: 7 })).toEqual({
      billReminderDaysBefore: 7,
    });
    expect(toPreferenceColumns({})).toEqual({});
  });
});

const DEFAULT_COLUMNS = {
  emailBillReminders: 1,
  emailBudgetAlerts: 1,
  emailAnomalies: 1,
  emailWeeklyDigest: 1,
  billReminderDaysBefore: 3,
};
