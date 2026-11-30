// Calendar-day helpers for a given IANA time zone.
// Instants are stored in UTC; a "day" is a local calendar date in the patient's zone.

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local calendar date ('YYYY-MM-DD') of an instant in `timeZone`. */
export function localDateOf(instant: Date, timeZone: string): string {
  if (Number.isNaN(instant.getTime())) throw new RangeError('Invalid instant');
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

/** Offset of `timeZone` from UTC at `instant`, in ms (Asia/Baku → +4h). */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** UTC instant of local midnight at the start of `date` in `timeZone`. */
function startOfLocalDay(year: number, month: number, day: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day);
  // Two passes handle zones whose offset differs between the guess and the real instant (DST).
  let start = guess - zoneOffsetMs(new Date(guess), timeZone);
  start = guess - zoneOffsetMs(new Date(start), timeZone);
  return new Date(start);
}

/**
 * Half-open UTC range [start, end) covering local calendar `date` in `timeZone`.
 * Use it as `consumed_at >= start AND consumed_at < end` so the index stays usable.
 */
export function dayRange(date: string, timeZone: string): { start: Date; end: Date } {
  const m = DATE_PATTERN.exec(date);
  if (!m) throw new RangeError(`Invalid date: ${date}`);
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];

  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new RangeError(`Invalid date: ${date}`);
  }

  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return {
    start: startOfLocalDay(year, month, day, timeZone),
    end: startOfLocalDay(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), timeZone),
  };
}
