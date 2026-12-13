// Server-only: reads httpOnly cookies. Never import from a Client Component.
import { cookies } from 'next/headers';
import { type AuthTokens, createApiClient, type TokenStore } from '@clinic/api-client';
import {
  ACCESS_COOKIE,
  ACCESS_MAX_AGE_S,
  cookieOptions,
  REFRESH_COOKIE,
  REFRESH_MAX_AGE_S,
} from './auth/cookies';
import { getLocale } from '../i18n/server';

const API_URL = process.env.API_URL!;

async function readTokens(): Promise<AuthTokens | null> {
  const jar = await cookies();
  const refreshToken = jar.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return null;
  // An empty access token just means "send no header": the API answers 401.
  return { accessToken: jar.get(ACCESS_COOKIE)?.value ?? '', refreshToken };
}

export async function writeSessionCookies(tokens: AuthTokens) {
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, tokens.accessToken, cookieOptions(ACCESS_MAX_AGE_S));
  jar.set(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(REFRESH_MAX_AGE_S));
}

export async function clearSessionCookies() {
  const jar = await cookies();
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
}

/**
 * For Server Component renders. Cookies can't be written during render, so this client
 * never refreshes (that would burn the refresh token); the proxy refreshes before render.
 */
export function renderApi() {
  const readOnly: TokenStore = { get: readTokens, set: async () => {}, clear: async () => {} };
  return createApiClient(API_URL, { tokens: readOnly, autoRefresh: false, locale: getLocale });
}

/** For Server Actions: cookies are writable, so rotated tokens are stored. */
export function actionApi() {
  const writable: TokenStore = {
    get: readTokens,
    set: writeSessionCookies,
    clear: clearSessionCookies,
  };
  return createApiClient(API_URL, { tokens: writable, locale: getLocale });
}

/** No tokens at all: login. */
export function anonymousApi() {
  return createApiClient(API_URL, { locale: getLocale });
}
