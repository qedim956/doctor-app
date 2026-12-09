import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { FluidTarget } from '@clinic/api-client';
import { fluidReminderTimes } from '@clinic/domain';
import { loadNotifications } from './notifications';
import { tr } from '../i18n/translate';

// Local "drink water" reminders, planned on the phone (no server, no push service).
// Lock-screen text never shows diagnoses or numbers (CLAUDE.md §18).

const CHANNEL = 'fluid-reminders';
const TYPE = 'fluid-reminder';
const ENABLED_KEY = 'fluidRemindersEnabled';

export async function remindersEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync(ENABLED_KEY)) !== 'off';
}

export async function setRemindersEnabled(enabled: boolean) {
  await SecureStore.setItemAsync(ENABLED_KEY, enabled ? 'on' : 'off');
}

type NotificationsModule = NonNullable<Awaited<ReturnType<typeof loadNotifications>>>;

let channelId: string | undefined = CHANNEL;

async function ensurePermission(Notifications: NotificationsModule): Promise<boolean> {
  if (Platform.OS === 'android') {
    // Expo Go on Android rejects channel creation; fall back to the default channel there.
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: tr('reminders.waterChannel'),
        importance: Notifications.AndroidImportance.DEFAULT,
      });
      channelId = CHANNEL;
    } catch {
      channelId = undefined;
    }
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function cancelOurs(Notifications: NotificationsModule) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.content.data?.type === TYPE)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

export type ReminderState = 'on' | 'off' | 'not_applicable' | 'permission_denied';

/**
 * Re-plan reminders from the current result and today's total. Called when the fluid
 * screen opens and after every logged drink. Only when the result asks to drink more
 * (`remindToDrink`, never with a fluid restriction); once a minimum intake target is
 * reached, today's remaining reminders are dropped.
 */
export async function syncFluidReminders(target: FluidTarget | null, totalMl: number, now = new Date()): Promise<ReminderState> {
  const Notifications = await loadNotifications();
  if (!Notifications) return 'not_applicable'; // reminders unavailable in this runtime
  await cancelOurs(Notifications);
  if (!target?.remindToDrink) return 'not_applicable';
  if (!(await remindersEnabled())) return 'off';
  if (!(await ensurePermission(Notifications))) return 'permission_denied';

  const goal = target.intakeTarget;
  const reached = goal?.kind === 'minimum' && totalMl >= goal.ml;
  const times = fluidReminderTimes(now, { skipToday: reached });
  for (const date of times) {
    await Notifications.scheduleNotificationAsync({
      content: { title: tr('reminders.waterTitle'), body: tr('reminders.waterBody'), data: { type: TYPE } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId },
    });
  }
  return 'on';
}
