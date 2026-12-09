import { z } from 'zod';
import { msg } from './text.js';

// Keyset pagination for growing lists (CLAUDE.md §16): newest first, `limit` items per page,
// `nextCursor` opaque to clients. A cursor names the last item seen (sort key + id), so new
// records arriving between pages never shift or repeat items the way an offset would.

export const PAGE_LIMIT_DEFAULT = 50;
export const PAGE_LIMIT_MAX = 100;

export type Page<T> = { items: T[]; nextCursor: string | null };
export type Cursor = { at: string; id: string };

const toBase64Url = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function encodeCursor(c: Cursor): string {
  return toBase64Url(JSON.stringify([c.at, c.id]));
}

const cursorShape = z.tuple([z.string().min(1), z.string().min(1)]);

/** null for a malformed cursor: the caller answers 400, never guesses a position. */
export function decodeCursor(s: string): Cursor | null {
  try {
    const parsed = cursorShape.safeParse(JSON.parse(fromBase64Url(s)));
    return parsed.success ? { at: parsed.data[0], id: parsed.data[1] } : null;
  } catch {
    return null;
  }
}

export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(PAGE_LIMIT_MAX).default(PAGE_LIMIT_DEFAULT),
  cursor: z
    .string()
    .optional()
    .refine((c) => c === undefined || decodeCursor(c) !== null, { message: msg('cursor_invalid') }),
});
export type PageQuery = z.output<typeof pageQuerySchema>;

/**
 * Turns `limit + 1` rows (already sorted newest first) into a page. `key` gives the sort
 * value and id of an item: the last returned item becomes the next cursor.
 */
export function toPage<T>(rows: T[], limit: number, key: (item: T) => Cursor): Page<T> {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > limit && last ? encodeCursor(key(last)) : null };
}
