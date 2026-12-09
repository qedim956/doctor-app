import { type NextRequest, NextResponse } from 'next/server';
import { API_PREFIX } from '@clinic/domain';
import type { Session } from '@clinic/api-client';
import {
  ACCESS_COOKIE,
  ACCESS_MAX_AGE_S,
  cookieOptions,
  REFRESH_COOKIE,
  REFRESH_MAX_AGE_S,
} from './lib/auth/cookies';

/**
 * Optimistic session handling before render (Node.js runtime):
 * - access cookie present → continue (the API still verifies every request)
 * - only refresh cookie → rotate it here, where cookies CAN be written, and forward the
 *   new tokens to this same request
 * - nothing → /login
 * Authorization itself is enforced by the API, not here.
 */

const LOGIN = '/login';

/**
 * Old refresh token → result of its rotation, kept for 30 s. Parallel requests (or ones
 * sent before the browser got the new cookies) reuse it instead of rotating the same
 * token twice, which the API would treat as theft and revoke the session.
 * Per process: a multi-instance deploy would need a shared store or an API grace period.
 */
const recentRotations = new Map<string, Promise<Session | null>>();
const ROTATION_MEMORY_MS = 30_000;

function rotate(refreshToken: string): Promise<Session | null> {
  let pending = recentRotations.get(refreshToken);
  if (!pending) {
    pending = fetch(`${process.env.API_URL}${API_PREFIX}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (res): Promise<Session | null> => (res.ok ? await res.json() : null))
      .catch(() => null);
    recentRotations.set(refreshToken, pending);
    setTimeout(() => recentRotations.delete(refreshToken), ROTATION_MEMORY_MS);
  }
  return pending;
}

export async function proxy(request: NextRequest) {
  const isLogin = request.nextUrl.pathname === LOGIN;
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;

  if (access) {
    return isLogin ? NextResponse.redirect(new URL('/', request.url)) : NextResponse.next();
  }
  if (!refresh) {
    return isLogin ? NextResponse.next() : NextResponse.redirect(new URL(LOGIN, request.url));
  }

  const session = await rotate(refresh);
  if (!session) {
    const res = isLogin ? NextResponse.next() : NextResponse.redirect(new URL(LOGIN, request.url));
    res.cookies.delete(ACCESS_COOKIE);
    res.cookies.delete(REFRESH_COOKIE);
    return res;
  }

  // Make the new tokens visible to this request's render, and store them in the browser.
  request.cookies.set(ACCESS_COOKIE, session.accessToken);
  request.cookies.set(REFRESH_COOKIE, session.refreshToken);
  const res = isLogin
    ? NextResponse.redirect(new URL('/', request.url))
    : NextResponse.next({ request: { headers: request.headers } });
  res.cookies.set(ACCESS_COOKIE, session.accessToken, cookieOptions(ACCESS_MAX_AGE_S));
  res.cookies.set(REFRESH_COOKIE, session.refreshToken, cookieOptions(REFRESH_MAX_AGE_S));
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
