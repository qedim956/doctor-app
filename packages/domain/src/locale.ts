import { z } from 'zod';

/** Supported languages (CLAUDE.md §17). Changing the language never changes patient data or targets. */
export const LOCALES = ['az', 'ru', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'az';

export const localeSchema = z.enum(LOCALES);
export const setLanguageSchema = z.object({ language: localeSchema });
export type SetLanguageInput = z.infer<typeof setLanguageSchema>;
