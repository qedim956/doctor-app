// expo-notifications is loaded on first use, not at import time: in some runtimes
// (e.g. an Expo Go build without the ExpoApplication native module) evaluating it throws,
// which would take down every screen that imports it. Resolves to null when unavailable.
type NotificationsModule = typeof import('expo-notifications');

let loading: Promise<NotificationsModule | null> | null = null;

export function loadNotifications(): Promise<NotificationsModule | null> {
  loading ??= import('expo-notifications')
    .then((N) => {
      N.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      return N;
    })
    .catch(() => null);
  return loading;
}
