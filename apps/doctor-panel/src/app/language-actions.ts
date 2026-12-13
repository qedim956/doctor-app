'use server';

import { cookies } from 'next/headers';
import { refresh } from 'next/cache';
import { localeSchema } from '@clinic/domain';
import { LANG_COOKIE } from '@/i18n/server';
import { REFRESH_COOKIE } from '@/lib/auth/cookies';
import { actionApi } from '@/lib/server-api';

const ONE_YEAR_S = 365 * 24 * 60 * 60;

/** Remember the panel language; when signed in, also store it on the account (§17). */
export async function setLanguageAction(language: unknown): Promise<void> {
  const parsed = localeSchema.safeParse(language);
  if (!parsed.success) return;
  const jar = await cookies();
  jar.set(LANG_COOKIE, parsed.data, { sameSite: 'lax', path: '/', maxAge: ONE_YEAR_S });
  if (jar.get(REFRESH_COOKIE)) await actionApi().auth.setLanguage(parsed.data).catch(() => undefined);
  refresh();
}
