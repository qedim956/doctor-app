import type { Locale } from './locale.js';
import { TEXTS } from './texts.js';

// Localizable text from shared code (validation messages, API errors, clinical explanations).
// Code writes a token, `msg('password_min', { min: 8 })` → "@password_min?min=8"; whoever shows
// it calls `localize(token, locale)`. Plain text passes through unchanged (CLAUDE.md §16, §17).

export type TextCode = keyof typeof TEXTS;
export type TextParams = Record<string, string | number>;

export function msg(code: TextCode, params?: TextParams): string {
  if (!params || Object.keys(params).length === 0) return `@${code}`;
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  return `@${code}?${q.toString()}`;
}

/** Code and params of a token; null for plain text or an unknown code. */
export function parseMsg(text: string): { code: TextCode; params: TextParams } | null {
  if (!text.startsWith('@')) return null;
  const [code = '', query = ''] = text.slice(1).split('?', 2);
  if (!(code in TEXTS)) return null;
  return { code: code as TextCode, params: Object.fromEntries(new URLSearchParams(query)) };
}

export function localize(text: string, locale: Locale): string {
  const m = parseMsg(text);
  if (!m) return text;
  const template = TEXTS[m.code][locale] ?? TEXTS[m.code].az;
  // A param may itself be a token (e.g. the weight label inside a basis): localized too.
  return template.replace(/\{(\w+)\}/g, (all, k: string) => (k in m.params ? localize(String(m.params[k]), locale) : all));
}
