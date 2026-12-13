import { DEFAULT_LOCALE, type Locale, LOCALES } from '@clinic/domain';

/** First supported language in an Accept-Language header (q-weights in order), else az. */
export function localeFromHeader(header: string | undefined): Locale {
  if (!header) return DEFAULT_LOCALE;
  const tags = header
    .split(',')
    .map((part) => {
      const [tag = '', ...params] = part.trim().split(';');
      const q = Number(params.find((p) => p.trim().startsWith('q='))?.trim().slice(2) ?? 1);
      return { lang: tag.toLowerCase().split('-')[0] ?? '', q: Number.isFinite(q) ? q : 0 };
    })
    .sort((a, b) => b.q - a.q);
  const hit = tags.find((t) => (LOCALES as readonly string[]).includes(t.lang));
  return hit ? (hit.lang as Locale) : DEFAULT_LOCALE;
}
