import { and, type AnyColumn, desc, eq, lt, or, type SQL } from 'drizzle-orm';
import { type Cursor, decodeCursor } from '@clinic/domain';

/**
 * Keyset filter for a list sorted by (`at` desc, `id` desc): rows strictly after the cursor.
 * `toValue` turns the cursor's `at` string back into the column's value (Date or date string).
 */
export function afterCursor(at: AnyColumn, id: AnyColumn, cursor: string | undefined, toValue: (s: string) => unknown = (s) => s): SQL | undefined {
  const c: Cursor | null = cursor ? decodeCursor(cursor) : null;
  if (!c) return undefined;
  const v = toValue(c.at);
  return or(lt(at, v), and(eq(at, v), lt(id, c.id)));
}

export const newestFirst = (at: AnyColumn, id: AnyColumn) => [desc(at), desc(id)];

/** Same ordering and filter for in-memory test doubles. */
export function pageInMemory<T extends { id: string }>(rows: T[], at: (r: T) => string, cursor: string | undefined, limit: number): T[] {
  const c = cursor ? decodeCursor(cursor) : null;
  return rows
    .slice()
    .sort((a, b) => at(b).localeCompare(at(a)) || b.id.localeCompare(a.id))
    .filter((r) => !c || at(r) < c.at || (at(r) === c.at && r.id < c.id))
    .slice(0, limit + 1);
}
