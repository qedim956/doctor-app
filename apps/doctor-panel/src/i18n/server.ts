// Server-only: reads the language cookie. Call inside a <Suspense> boundary (cacheComponents).
import { cookies } from 'next/headers';
import { DEFAULT_LOCALE, type Locale, localeSchema } from '@clinic/domain';
import { i18nFor } from './messages';

/** Not secret, only a UI preference; the account's language is stored by the API too. */
export const LANG_COOKIE = 'clinic_lang';

export async function getLocale(): Promise<Locale> {
  const parsed = localeSchema.safeParse((await cookies()).get(LANG_COOKIE)?.value);
  return parsed.success ? parsed.data : DEFAULT_LOCALE;
}

export async function getI18n() {
  return i18nFor(await getLocale());
}
