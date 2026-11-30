import * as SecureStore from 'expo-secure-store';
import type { AuthTokens, TokenStore } from '@clinic/api-client';

const KEY = 'clinic.auth.tokens';

function isTokens(x: unknown): x is AuthTokens {
  return (
    typeof x === 'object' &&
    x !== null &&
    'accessToken' in x &&
    'refreshToken' in x &&
    typeof x.accessToken === 'string' &&
    typeof x.refreshToken === 'string'
  );
}

/** Tokens live in the OS keychain/keystore, never in AsyncStorage. */
export const secureTokenStore: TokenStore = {
  async get() {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return isTokens(parsed) ? parsed : null;
    } catch {
      return null;
    }
  },
  async set(tokens) {
    await SecureStore.setItemAsync(KEY, JSON.stringify(tokens));
  },
  async clear() {
    await SecureStore.deleteItemAsync(KEY);
  },
};
