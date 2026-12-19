import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import type { Locale, PushKind } from '@clinic/domain';
import { api } from './api';
import { loadNotifications } from './notifications';

const CHANNEL = 'updates';
/** The token this device registered, so logout can remove it. */
let registered: string | null = null;

/** EAS project id (set by `eas init`); without it Expo cannot issue a push token. */
const projectId = (): string | undefined =>
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;

/**
 * Server push (CLAUDE.md §18): asks permission, gets the Expo push token and registers it for the
 * signed-in account. Silently does nothing where push is unavailable (Expo Go, emulator, no EAS project).
 */
export async function registerForPush(language: Locale): Promise<void> {
  const id = projectId();
  const Notifications = await loadNotifications();
  if (!id || !Notifications || Platform.OS === 'web') return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'NefroDoc', importance: Notifications.AndroidImportance.DEFAULT });
    }
    const perm = await Notifications.getPermissionsAsync();
    const granted = perm.granted || (perm.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
    if (!granted) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    await api.notifications.registerPushToken({ token, platform: Platform.OS === 'ios' ? 'ios' : 'android', language });
    registered = token;
  } catch {
    // Push is a convenience: the app works without it.
  }
}

/** Logout: this device stops receiving the account's notifications. Call before the tokens are cleared. */
export async function unregisterPush(): Promise<void> {
  const token = registered;
  registered = null;
  if (token) await api.notifications.unregisterPushToken(token).catch(() => undefined);
}

/** Opening a notification goes to the screen it is about. */
export async function listenForPushTaps(role: 'patient' | 'doctor'): Promise<() => void> {
  const Notifications = await loadNotifications();
  if (!Notifications) return () => undefined;
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const kind = (r.notification.request.content.data as { kind?: PushKind } | undefined)?.kind;
    if (kind === 'plan_approved' && role === 'patient') router.push('/(tabs)/meals');
    else if ((kind === 'plan_for_review' || kind === 'link_request') && role === 'doctor') router.push('/clinician');
  });
  return () => sub.remove();
}
