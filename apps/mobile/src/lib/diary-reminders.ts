import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { MonitoringOverview } from '@clinic/api-client';
import { DIARY_REMINDER_HOUR, diaryReminderTimes } from '@clinic/domain';
import { loadNotifications } from './notifications';
import { tr } from '../i18n/translate';

// Local "complete your food record" reminders, planned on the phone (no server, no push service).
// Lock-screen text never shows diagnoses or numbers (CLAUDE.md §18).

const CHANNEL = 'diary-reminders';
const TYPE = 'diary-reminder';
const ENABLED_KEY = 'diaryRemindersEnabled';

export const REMINDER_TIME = { hour: DIARY_REMINDER_HOUR, minute: 0 };
export const reminderTimeLabel = `${String(REMINDER_TIME.hour).padStart(2, '0')}:${String(REMINDER_TIME.minute).padStart(2, '0')}`;

export async function diaryRemindersEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync(ENABLED_KEY)) !== 'off';
}

export async function setDiaryRemindersEnabled(enabled: boolean) {
  await SecureStore.setItemAsync(ENABLED_KEY, enabled ? 'on' : 'off');
}

export type DiaryReminderState = 'on' | 'off' | 'not_applicable' | 'permission_denied' | 'unavailable';

/**
 * Re-plan reminders from the latest monitoring overview. Called whenever the diary screen
 * loads it (so also after a logged meal). Reminders run only while the 3-day record is
 * incomplete; once it is complete, the remaining ones are dropped.
 */
export async function syncDiaryReminders(overview: MonitoringOverview, now = new Date()): Promise<DiaryReminderState> {
  const { status } = overview.diary;
  const applies = status === 'incomplete' || status === 'complete';
  const Notifications = await loadNotifications();
  if (!Notifications) return applies ? 'unavailable' : 'not_applicable'; // module missing in this runtime

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.content.data?.type === TYPE)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );

  if (!applies) return 'not_applicable';
  if (!(await diaryRemindersEnabled())) return 'off';
  if (status === 'complete') return 'on'; // nothing left to remind about

  // Expo Go on Android rejects channel creation; fall back to the default channel there.
  let channelId: string | undefined;
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: tr('reminders.diaryChannel'),
        importance: Notifications.AndroidImportance.DEFAULT,
      });
      channelId = CHANNEL;
    } catch {
      channelId = undefined;
    }
  }
  const perm = await Notifications.getPermissionsAsync();
  const granted = perm.granted || (perm.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
  if (!granted) return 'permission_denied';

  for (const date of diaryReminderTimes(now, undefined, REMINDER_TIME.hour, REMINDER_TIME.minute)) {
    await Notifications.scheduleNotificationAsync({
      content: { title: tr('reminders.diaryTitle'), body: tr('reminders.diaryBody'), data: { type: TYPE } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId },
    });
  }
  return 'on';
}
