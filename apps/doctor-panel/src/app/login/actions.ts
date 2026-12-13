'use server';

import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { API_PREFIX, localize, loginSchema } from '@clinic/domain';
import { getI18n, LANG_COOKIE } from '@/i18n/server';
import { type ActionError, toActionError } from '@/lib/action-result';
import { actionApi, anonymousApi, writeSessionCookies } from '@/lib/server-api';

export type LoginState = ActionError | null;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const { t, locale } = await getI18n();
  const parsed = loginSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: issue ? localize(issue.message, locale) : t('common.checkData') };
  }

  let session;
  try {
    session = await anonymousApi().auth.login(parsed.data);
  } catch (e) {
    return toActionError(e, t);
  }

  if (session.user.role !== 'doctor') {
    // Valid patient credentials, wrong app: revoke the session we just created.
    await fetch(`${process.env.API_URL}${API_PREFIX}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    }).catch(() => undefined);
    return { ok: false, message: t('login.doctorsOnly') };
  }

  await writeSessionCookies(session);
  // The account's language wins over the one picked on the login page (§17).
  (await cookies()).set(LANG_COOKIE, session.user.language, { sameSite: 'lax', path: '/', maxAge: 365 * 24 * 60 * 60 });
  redirect('/');
}

export async function logoutAction() {
  await actionApi()
    .auth.logout()
    .catch(() => undefined); // cookies are cleared by the token store either way
  redirect('/login');
}
