import { createApiClient } from '@clinic/api-client';
import { secureTokenStore } from './auth/secure-token-store';
import { activeLocale } from '../i18n/translate';

// The client is created once at module level; AuthProvider subscribes to session expiry here.
let sessionExpiredListener: (() => void) | null = null;

export function setSessionExpiredListener(listener: (() => void) | null) {
  sessionExpiredListener = listener;
}

export const api = createApiClient(process.env.EXPO_PUBLIC_API_URL!, {
  tokens: secureTokenStore,
  onSessionExpired: () => sessionExpiredListener?.(),
  locale: activeLocale,
});
