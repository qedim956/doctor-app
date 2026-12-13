import type { Locale } from '@clinic/domain';

type Tree = { readonly [k: string]: string | Tree };
/** Same keys as the Azerbaijani source, any string values. */
export type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

/**
 * One namespace of UI texts, the three languages side by side. Azerbaijani is the source;
 * ru/en must have exactly the same keys (a missing or extra key fails the typecheck).
 * Clinical terms in ru/en are drafts until medically reviewed (CLAUDE.md §17).
 */
export function defineMessages<const T extends Tree>(az: T, other: { ru: Shape<T>; en: Shape<T> }): Record<Locale, Shape<T>> {
  const source: Shape<T> = az as Shape<T>; // T is the literal tree; Shape<T> widens its leaves to string
  return { az: source, ...other };
}
