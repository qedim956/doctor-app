import { describe, expect, it } from 'vitest';
import { isLabStale, LAB_STALE_AFTER_MONTHS, subtractMonths } from './lab-dates.js';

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

describe('isLabStale (Asia/Baku)', () => {
  const NOW = new Date('2026-11-30T10:00:00Z'); // 14:00 Baku

  it(`uses ${LAB_STALE_AFTER_MONTHS} months by default: the boundary day is still fresh`, () => {
    expect(isLabStale('2026-08-30', NOW, 'Asia/Baku')).toBe(false);
    expect(isLabStale('2026-08-29', NOW, 'Asia/Baku')).toBe(true);
    expect(isLabStale('2026-11-30', NOW, 'Asia/Baku')).toBe(false);
  });

  it('counts from the Baku date, not the UTC date', () => {
    const afterBakuMidnight = new Date('2026-11-30T21:00:00Z'); // 01:00 on 1 Dec in Baku
    expect(isLabStale('2026-08-31', afterBakuMidnight, 'Asia/Baku')).toBe(true);
    expect(isLabStale('2026-09-01', afterBakuMidnight, 'Asia/Baku')).toBe(false);
  });

  it('accepts another period (per lab type, once the nephrologist sets it)', () => {
    expect(isLabStale('2026-10-29', NOW, 'Asia/Baku', 1)).toBe(true);
  });
});
