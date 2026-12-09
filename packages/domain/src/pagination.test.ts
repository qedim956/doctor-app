import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor, pageQuerySchema, toPage } from './pagination.js';

describe('pagination', () => {
  it('cursor round-trips and is URL-safe', () => {
    const c = { at: '2026-12-09T08:00:00.000Z', id: 'a1b2-ç' };
    const s = encodeCursor(c);
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCursor(s)).toEqual(c);
  });

  it('malformed cursors are rejected, never guessed', () => {
    expect(decodeCursor('not-base64!')).toBeNull();
    expect(decodeCursor(encodeCursor({ at: 'x', id: 'y' }).slice(0, 4))).toBeNull();
    expect(pageQuerySchema.safeParse({ cursor: 'garbage' }).success).toBe(false);
  });

  it('query: default and maximum limit, strings from the URL are coerced', () => {
    expect(pageQuerySchema.parse({})).toEqual({ limit: 50 });
    expect(pageQuerySchema.parse({ limit: '10' }).limit).toBe(10);
    expect(pageQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
  });

  it('limit + 1 rows give a next cursor at the last returned item', () => {
    const rows = [3, 2, 1].map((n) => ({ id: `i${n}`, at: `2026-12-0${n}` }));
    const page = toPage(rows, 2, (r) => ({ at: r.at, id: r.id }));
    expect(page.items.map((r) => r.id)).toEqual(['i3', 'i2']);
    expect(decodeCursor(page.nextCursor!)).toEqual({ at: '2026-12-02', id: 'i2' });
    expect(toPage(rows, 3, (r) => ({ at: r.at, id: r.id })).nextCursor).toBeNull();
  });
});
