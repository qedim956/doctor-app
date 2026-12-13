import { DEFAULT_LOCALE, type Locale, localize } from '@clinic/domain';
import { MESSAGES, type Messages } from './messages';

/** Dotted path to every string, e.g. 'profile.signOut'. */
type Paths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Paths<Messages>;
export type Params = Record<string, string | number>;

/** Looks up `key` in `locale` and fills `{name}` placeholders. Falls back to Azerbaijani, then the key. */
export function translate(locale: Locale, key: MessageKey, params: Params = {}): string {
  const find = (m: Messages) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], m);
  const raw = find(MESSAGES[locale]) ?? find(MESSAGES.az);
  const text = typeof raw === 'string' ? raw : key;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

// The current language for code outside React (notification texts, error mapping).
// I18nProvider keeps it in step; components use useI18n() so they re-render on change.
let active: Locale = DEFAULT_LOCALE;
export const setActiveLocale = (l: Locale) => {
  active = l;
};
export const activeLocale = () => active;
/** Text from shared code or the API (a `msg()` token or plain text) in the active language. */
export const txt = (text: string) => localize(text, active);
export const tr = (key: MessageKey, params?: Params) => translate(active, key, params);

/** BCP-47 tag for dates and numbers. */
export const INTL_TAG: Record<Locale, string> = { az: 'az-AZ', ru: 'ru-RU', en: 'en-GB' };
export const intlTag = () => INTL_TAG[active];

/** Localized name from a { az, ru, en } record (foods, recipes); Azerbaijani when the language is missing. */
export const localName = (names: Partial<Record<Locale, string | null>> & { az: string }) => names[active] || names.az;
