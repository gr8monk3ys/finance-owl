import { DEFAULT_BILL_REMINDER_DAYS_BEFORE } from '../jobs/bill-reminder-window';

/** What the API reads and writes. The table stores the toggles as 0/1 integers. */
export interface NotificationPreferences {
  emailBillReminders: boolean;
  emailBudgetAlerts: boolean;
  emailAnomalies: boolean;
  emailWeeklyDigest: boolean;
  billReminderDaysBefore: number;
}

export interface NotificationPreferenceColumns {
  emailBillReminders: number;
  emailBudgetAlerts: number;
  emailAnomalies: number;
  emailWeeklyDigest: number;
  billReminderDaysBefore: number;
}

/** Matches the column defaults in `notification_preferences`. */
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  emailBillReminders: true,
  emailBudgetAlerts: true,
  emailAnomalies: true,
  emailWeeklyDigest: true,
  billReminderDaysBefore: DEFAULT_BILL_REMINDER_DAYS_BEFORE,
};

export function toNotificationPreferences(
  row: NotificationPreferenceColumns | null | undefined,
): NotificationPreferences {
  if (!row) return { ...DEFAULT_NOTIFICATION_PREFERENCES };

  return {
    emailBillReminders: row.emailBillReminders !== 0,
    emailBudgetAlerts: row.emailBudgetAlerts !== 0,
    emailAnomalies: row.emailAnomalies !== 0,
    emailWeeklyDigest: row.emailWeeklyDigest !== 0,
    billReminderDaysBefore: row.billReminderDaysBefore,
  };
}

export function toPreferenceColumns(
  update: Partial<NotificationPreferences>,
): Partial<NotificationPreferenceColumns> {
  const columns: Partial<NotificationPreferenceColumns> = {};
  if (update.emailBillReminders !== undefined) {
    columns.emailBillReminders = update.emailBillReminders ? 1 : 0;
  }
  if (update.emailBudgetAlerts !== undefined) {
    columns.emailBudgetAlerts = update.emailBudgetAlerts ? 1 : 0;
  }
  if (update.emailAnomalies !== undefined) {
    columns.emailAnomalies = update.emailAnomalies ? 1 : 0;
  }
  if (update.emailWeeklyDigest !== undefined) {
    columns.emailWeeklyDigest = update.emailWeeklyDigest ? 1 : 0;
  }
  if (update.billReminderDaysBefore !== undefined) {
    columns.billReminderDaysBefore = update.billReminderDaysBefore;
  }
  return columns;
}
