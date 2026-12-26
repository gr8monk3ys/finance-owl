import client from './client';
import type { NotificationPreferences } from '../types';

/**
 * Get the user's email notification preferences (the defaults if none are saved).
 */
export async function getPreferences(): Promise<NotificationPreferences> {
  const { data } = await client.get<NotificationPreferences>('/notifications/preferences');
  return data;
}

/**
 * Save the given preferences and leave the rest as they are.
 */
export async function updatePreferences(
  updates: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const { data } = await client.put<NotificationPreferences>('/notifications/preferences', updates);
  return data;
}
