import { describe, expect, it } from 'vitest';
import { dayRange, localDateOf } from './day.js';

const BAKU = 'Asia/Baku'; // UTC+4, no DST
const HOUR = 60 * 60 * 1000;

describe('localDateOf', () => {
  it.each([
    // Baku midnight is 20:00 UTC of the previous day
    { utc: '2026-11-30T19:59:59Z', expected: '2026-11-30' },
    { utc: '2026-11-30T20:00:00Z', expected: '2026-12-01' },
    { utc: '2026-11-30T00:00:00Z', expected: '2026-11-30' },
    { utc: '2026-12-31T20:30:00Z', expected: '2027-01-01' },
  ])('$utc → $expected (Baku)', ({ utc, expected }) => {
    expect(localDateOf(new Date(utc), BAKU)).toBe(expected);
  });

  it('rejects an invalid instant', () => {
    expect(() => localDateOf(new Date('nope'), BAKU)).toThrow(RangeError);
  });
});

describe('dayRange', () => {
  it('covers Baku local midnight to midnight as a half-open UTC range', () => {
    const { start, end } = dayRange('2026-11-30', BAKU);
    expect(start.toISOString()).toBe('2026-11-29T20:00:00.000Z');
    expect(end.toISOString()).toBe('2026-11-30T20:00:00.000Z');
  });

  it('crosses month and year boundaries', () => {
    expect(dayRange('2026-12-31', BAKU).end.toISOString()).toBe('2026-12-31T20:00:00.000Z');
    expect(dayRange('2027-01-01', BAKU).start.toISOString()).toBe('2026-12-31T20:00:00.000Z');
    expect(dayRange('2028-02-29', BAKU).start.toISOString()).toBe('2028-02-28T20:00:00.000Z');
  });

  it('agrees with localDateOf at both edges', () => {
    const { start, end } = dayRange('2026-11-30', BAKU);
    expect(localDateOf(start, BAKU)).toBe('2026-11-30');
    expect(localDateOf(new Date(end.getTime() - 1), BAKU)).toBe('2026-11-30');
    expect(localDateOf(end, BAKU)).toBe('2026-12-01');
  });

  // Not needed for Baku today, but proves the helper works once patients get their own zone.
  it('handles DST days (Europe/Berlin): 23h in spring, 25h in autumn', () => {
    const spring = dayRange('2026-03-29', 'Europe/Berlin');
    expect(spring.start.toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(spring.end.getTime() - spring.start.getTime()).toBe(23 * HOUR);

    const autumn = dayRange('2026-10-25', 'Europe/Berlin');
    expect(autumn.start.toISOString()).toBe('2026-10-24T22:00:00.000Z');
    expect(autumn.end.getTime() - autumn.start.getTime()).toBe(25 * HOUR);
  });

  it.each(['2026-02-30', '2026-13-01', '2026-1-01', '30.11.2026', ''])(
    'rejects invalid date %j',
    (date) => {
      expect(() => dayRange(date, BAKU)).toThrow(RangeError);
    },
  );
});
