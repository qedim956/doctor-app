import { describe, expect, it } from 'vitest';
import { labDateWindow, subtractMonths } from './lab-dates.js';

describe('subtractMonths', () => {
  it.each([
    { date: '2026-11-30', months: 3, expected: '2026-08-30' },
    { date: '2026-02-15', months: 3, expected: '2025-11-15' }, // crosses the year
    { date: '2026-05-31', months: 3, expected: '2026-02-28' }, // clamp to month end
    { date: '2028-05-31', months: 3, expected: '2028-02-29' }, // leap year
    { date: '2026-07-31', months: 3, expected: '2026-04-30' },
    { date: '2026-11-30', months: 0, expected: '2026-11-30' },
  ])('$date − $months → $expected', ({ date, months, expected }) => {
    expect(subtractMonths(date, months)).toBe(expected);
  });

  it('rejects a malformed date', () => {
    expect(() => subtractMonths('30.11.2026', 3)).toThrow(RangeError);
  });
});

describe('labDateWindow (Asia/Baku)', () => {
  it('is today back to 3 months ago, inclusive', () => {
    const now = new Date('2026-11-30T10:00:00Z'); // 14:00 Baku
    expect(labDateWindow(now, 'Asia/Baku')).toEqual({
      earliest: '2026-08-30',
      latest: '2026-11-30',
    });
  });

  it('uses the Baku date, not the UTC date, right after local midnight', () => {
    const now = new Date('2026-11-30T21:00:00Z'); // 01:00 on 1 Dec in Baku
    expect(labDateWindow(now, 'Asia/Baku')).toEqual({
      earliest: '2026-09-01',
      latest: '2026-12-01',
    });
  });
});
