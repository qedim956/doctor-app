'use server';

import { redirect } from 'next/navigation';
import { API_PREFIX } from '@clinic/domain';
import { loginSchema } from '@clinic/domain';
import { type ActionError, toActionError } from '@/lib/action-result';
import { actionApi, anonymousApi, writeSessionCookies } from '@/lib/server-api';

export type LoginState = ActionError | null;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? 'Məlumatları yoxlayın' };
  }

  let session;
  try {
    session = await anonymousApi().auth.login(parsed.data);
  } catch (e) {
    return toActionError(e);
  }

  if (session.user.role !== 'doctor') {
    // Valid patient credentials, wrong app: revoke the session we just created.
    await fetch(`${process.env.API_URL}${API_PREFIX}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    }).catch(() => undefined);
    return { ok: false, message: 'Panel yalnız həkimlər üçündür. Xəstələr mobil tətbiqdən istifadə edir.' };
  }

  await writeSessionCookies(session);
  redirect('/');
}

export async function logoutAction() {
  await actionApi()
    .auth.logout()
    .catch(() => undefined); // cookies are cleared by the token store either way
  redirect('/login');
}
