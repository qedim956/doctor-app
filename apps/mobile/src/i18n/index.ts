import { az } from './az';

// Minimal localization without a library: one flat dictionary per language.
// Adding a language = a new file with the same keys + an entry in `dictionaries`.
export type Lang = 'az';
export type MessageKey = keyof typeof az;

const dictionaries: Record<Lang, Record<MessageKey, string>> = { az };

export const availableLanguages: readonly Lang[] = ['az'];
let current: Lang = 'az';

export function getLanguage(): Lang {
  return current;
}

export function setLanguage(lang: Lang): void {
  current = lang;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let text = dictionaries[current][key];
  if (params) {
    for (const [name, value] of Object.entries(params)) text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}
