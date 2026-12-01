import type { Answer, Field, VisiblePage } from '@clinic/domain';

/** The questionnaire shown after login and on the home card. */
export const INTAKE_KEY = 'intake';

export type Position = VisiblePage['position'];

const order = (p: Position) => p.module * 1000 + p.page;

/** First visible page at or after `cursor` (pages can hide as answers change). */
export function pageAt(pages: VisiblePage[], cursor: Position | null): number {
  if (!cursor) return 0;
  const i = pages.findIndex((p) => order(p.position) >= order(cursor));
  return i === -1 ? pages.length - 1 : i;
}

/** Where to start: the first page with an unanswered field, else the first page. */
export function firstOpenPage(pages: VisiblePage[], isAnswered: (key: string) => boolean): Position | null {
  const open = pages.find((p) => p.fields.some((f) => !isAnswered(f.key)));
  return (open ?? pages[0])?.position ?? null;
}

/** Text in a number box → number, accepting a decimal comma. null = not a number. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Toggle an option of a multi-choice field; an exclusive option replaces everything else. */
export function toggleOption(field: Field, current: string[], value: string): string[] {
  if (field.kind !== 'multi_choice') return [value];
  if (current.includes(value)) return current.filter((v) => v !== value);
  const exclusive = new Set(field.options.filter((o) => o.exclusive).map((o) => o.value));
  if (exclusive.has(value)) return [value];
  return [...current.filter((v) => !exclusive.has(v)), value];
}

export function isUnknown(a: Answer | undefined): boolean {
  return a !== undefined && 'unknown' in a;
}

export function valueOf(a: Answer | undefined) {
  return a !== undefined && 'value' in a ? a.value : undefined;
}

/** Required on this page given the current answers (static or `requiredWhen`). */
export function isRequired(field: Field, requiredKeys: ReadonlySet<string>): boolean {
  return field.requirement === 'required_for_plan' || requiredKeys.has(field.key);
}
