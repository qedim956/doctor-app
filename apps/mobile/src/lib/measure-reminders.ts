import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { loadNotifications } from './notifications';

// Daily local reminders to measure blood pressure or glucose, at times the patient picks.
// Planned on the phone (no server). Lock-screen text has no values or diagnoses (CLAUDE.md §18).

export type MeasureKind = 'bp' | 'glucose';
export const REMINDER_SLOTS = [
  { key: 'morning', label: 'Səhər 08:00', hour: 8, minute: 0 },
  { key: 'evening', label: 'Axşam 20:00', hour: 20, minute: 0 },
] as const;
export type ReminderSlot = (typeof REMINDER_SLOTS)[number]['key'];

const TEXT: Record<MeasureKind, { title: string; body: string }> = {
  bp: { title: 'Təzyiq ölçmə vaxtı', body: 'Təzyiqinizi ölçüb tətbiqdə qeyd edin.' },
  glucose: { title: 'Şəkər ölçmə vaxtı', body: 'Şəkərinizi ölçüb tətbiqdə qeyd edin.' },
};

const storeKey = (kind: MeasureKind) => `measureReminders.${kind}`;
const typeOf = (kind: MeasureKind) => `measure-reminder-${kind}`;

export async function measureReminderSlots(kind: MeasureKind): Promise<ReminderSlot[]> {
  const raw = await SecureStore.getItemAsync(storeKey(kind));
  const keys = REMINDER_SLOTS.map((s) => s.key) as readonly string[];
  return (raw ? raw.split(',') : []).filter((k): k is ReminderSlot => keys.includes(k));
}

export type MeasureReminderResult = 'ok' | 'permission_denied' | 'unavailable';

/** Saves the chosen times and re-plans this kind's daily reminders. */
export async function setMeasureReminderSlots(kind: MeasureKind, slots: ReminderSlot[]): Promise<MeasureReminderResult> {
  await SecureStore.setItemAsync(storeKey(kind), slots.join(','));
  const Notifications = await loadNotifications();
  if (!Notifications) return 'unavailable';

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((n) => n.content.data?.type === typeOf(kind)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (slots.length === 0) return 'ok';

  const perm = await Notifications.getPermissionsAsync();
  const granted = perm.granted || (perm.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
  if (!granted) return 'permission_denied';

  // Expo Go on Android rejects channel creation; fall back to the default channel there.
  let channelId: string | undefined;
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync('measure-reminders', {
        name: 'Ölçmə xatırlatmaları',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
      channelId = 'measure-reminders';
    } catch {
      channelId = undefined;
    }
  }
  for (const slot of REMINDER_SLOTS.filter((s) => slots.includes(s.key))) {
    await Notifications.scheduleNotificationAsync({
      content: { ...TEXT[kind], data: { type: typeOf(kind) } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: slot.hour, minute: slot.minute, channelId },
    });
  }
  return 'ok';
}
