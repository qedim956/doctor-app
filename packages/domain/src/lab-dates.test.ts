import { describe, expect, it } from 'vitest';
import { LAB_FRESHNESS_MONTHS, labFreshness, subtractMonths } from './lab-dates.js';
import { LAB_TYPES } from './labs.js';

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

describe('labFreshness (Asia/Baku)', () => {
  const NOW = new Date('2026-11-30T10:00:00Z'); // 14:00 Baku
  const WINDOWS = { ...LAB_FRESHNESS_MONTHS, creatinine: null }; // creatinine without a window

  it('K3 (owner, 2026-12-01): every lab type is current for 3 months', () => {
    for (const type of LAB_TYPES) {
      expect(LAB_FRESHNESS_MONTHS[type]).toBe(3);
      expect(labFreshness(type, '2026-08-30', NOW, 'Asia/Baku')).toBe('fresh');
      expect(labFreshness(type, '2026-08-29', NOW, 'Asia/Baku')).toBe('stale');
    }
  });

  it('a type without a window is unknown, never fresh', () => {
    expect(labFreshness('potassium', '2026-08-29', NOW, 'Asia/Baku', WINDOWS)).toBe('stale');
    expect(labFreshness('creatinine', '2026-08-29', NOW, 'Asia/Baku', WINDOWS)).toBe('unknown');
  });

  it('the boundary day is still fresh', () => {
    expect(labFreshness('potassium', '2026-08-30', NOW, 'Asia/Baku', WINDOWS)).toBe('fresh');
    expect(labFreshness('potassium', '2026-11-30', NOW, 'Asia/Baku', WINDOWS)).toBe('fresh');
  });

  it('counts from the Baku date, not the UTC date', () => {
    const afterBakuMidnight = new Date('2026-11-30T21:00:00Z'); // 01:00 on 1 Dec in Baku
    expect(labFreshness('potassium', '2026-08-31', afterBakuMidnight, 'Asia/Baku', WINDOWS)).toBe('stale');
    expect(labFreshness('potassium', '2026-09-01', afterBakuMidnight, 'Asia/Baku', WINDOWS)).toBe('fresh');
  });
});
