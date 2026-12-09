import type { Locale } from '@clinic/domain';
import { az } from './az';
import { en } from './en';
import { ru } from './ru';
import { activeLocale, setActiveLocale } from './translate';

// Onboarding texts: one flat dictionary per language (az is the source; ru/en have the same keys).
// The language is the app-wide one from I18nProvider (see translate.ts).
export type Lang = Locale;
export type MessageKey = keyof typeof az;

const dictionaries: Record<Lang, Record<MessageKey, string>> = { az, ru, en };

export const availableLanguages: readonly Lang[] = ['az', 'ru', 'en'];

export function getLanguage(): Lang {
  return activeLocale();
}

export function setLanguage(lang: Lang): void {
  setActiveLocale(lang);
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let text = dictionaries[activeLocale()][key];
  if (params) {
    for (const [name, value] of Object.entries(params)) text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}
