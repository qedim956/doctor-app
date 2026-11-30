// Tokens live in httpOnly cookies: browser JavaScript can never read them.

export const ACCESS_COOKIE = 'clinic_at';
export const REFRESH_COOKIE = 'clinic_rt';

/** One minute shorter than the API's 15 min access token, so the proxy refreshes before it expires. */
export const ACCESS_MAX_AGE_S = 14 * 60;
/** Same as the API's refresh token lifetime. */
export const REFRESH_MAX_AGE_S = 30 * 24 * 60 * 60;

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}
