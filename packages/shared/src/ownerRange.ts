import { isValidCalendarDateString, todayIST } from './dealStateMachine.js';

/**
 * The owner page's date ranges (SPEC 12a). Every range is a pair of India Standard Time calendar
 * dates, both included, or no dates at all for all time. The web turns a preset into dates with
 * `ownerPresetDates`; the API turns dates into instants (`apps/api/src/owner/range.ts`).
 */
export const OWNER_RANGE_PRESETS = [
  'this-month',
  'last-month',
  'last-90-days',
  'all',
  'custom',
] as const;
export type OwnerRangePreset = (typeof OWNER_RANGE_PRESETS)[number];

/** Two India Standard Time calendar dates, `YYYY-MM-DD`, both included. */
export interface OwnerDateRange {
  from: string;
  to: string;
}

function dateString(year: number, monthIndex: number, day: number): string {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

/**
 * The dates of a preset on the India Standard Time day of `now`. This month and the last 90 days
 * end today; last month is the whole previous calendar month; the last 90 days are today and the
 * 89 days before it. All time has no dates.
 */
export function ownerPresetDates(
  preset: Exclude<OwnerRangePreset, 'custom'>,
  now: Date,
): OwnerDateRange | null {
  const today = todayIST(now);
  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  switch (preset) {
    case 'this-month':
      return { from: dateString(year, month - 1, 1), to: today };
    case 'last-month':
      return { from: dateString(year, month - 2, 1), to: dateString(year, month - 1, 0) };
    case 'last-90-days':
      return { from: dateString(year, month - 1, day - 89), to: today };
    case 'all':
      return null;
  }
}

/** A real calendar date: `2026-02-31` is refused, not rolled into March. */
export function isOwnerCalendarDate(value: string): boolean {
  return isValidCalendarDateString(value);
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return { year, month, day };
}

function dayNumber(date: string): number {
  const { year, month, day } = parseDate(date);
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
}

function fromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** How many calendar days a range holds, both ends included. */
export function ownerRangeDays(range: OwnerDateRange): number {
  return dayNumber(range.to) - dayNumber(range.from) + 1;
}

/**
 * The period a range is compared with (SPEC 12a), as India Standard Time calendar dates. A range
 * that is a whole calendar month is compared with the whole month before it. A range from the 1st
 * to a day inside the same month (month to date) is compared with the same days of the month
 * before, ending on its last day when that month is shorter. Any other range is compared with the
 * period of the same length immediately before it. All time has none.
 */
export function ownerPreviousRange(range: OwnerDateRange | null): OwnerDateRange | null {
  if (!range) return null;
  const from = parseDate(range.from);
  const to = parseDate(range.to);
  if (from.day === 1 && from.year === to.year && from.month === to.month) {
    const previousYear = from.month === 1 ? from.year - 1 : from.year;
    const previousMonth = from.month === 1 ? 12 : from.month - 1;
    const last = lastDayOfMonth(previousYear, previousMonth);
    const wholeMonth = to.day === lastDayOfMonth(to.year, to.month);
    return {
      from: dateString(previousYear, previousMonth - 1, 1),
      to: dateString(previousYear, previousMonth - 1, wholeMonth ? last : Math.min(to.day, last)),
    };
  }
  const days = ownerRangeDays(range);
  const start = dayNumber(range.from);
  return { from: fromDayNumber(start - days), to: fromDayNumber(start - 1) };
}

/** One point of a trend series is a day, a week (starting Monday) or a month. */
export type OwnerSeriesBucket = 'day' | 'week' | 'month';

/** One point a day up to 90 days, one a week up to 400 days, and one a month beyond that. */
export const OWNER_SERIES_DAY_LIMIT = 90;
export const OWNER_SERIES_WEEK_LIMIT = 400;

export function ownerSeriesBucket(days: number): OwnerSeriesBucket {
  if (days <= OWNER_SERIES_DAY_LIMIT) return 'day';
  if (days <= OWNER_SERIES_WEEK_LIMIT) return 'week';
  return 'month';
}

/** The key of the bucket a calendar date falls in: `YYYY-MM-DD` (the Monday for a week) or `YYYY-MM`. */
export function ownerBucketKey(date: string, bucket: OwnerSeriesBucket): string {
  if (bucket === 'day') return date;
  if (bucket === 'month') return date.slice(0, 7);
  const n = dayNumber(date);
  // 1 January 1970 was a Thursday, so day number 0 is a Thursday and Monday is (n + 3) % 7 == 0.
  const sinceMonday = (((n + 3) % 7) + 7) % 7;
  return fromDayNumber(n - sinceMonday);
}

/** Every bucket key from the range's first day to its last, in order, with none left out. */
export function ownerBucketKeys(range: OwnerDateRange, bucket: OwnerSeriesBucket): string[] {
  const keys: string[] = [];
  const last = dayNumber(range.to);
  if (bucket === 'month') {
    let { year, month } = parseDate(range.from);
    const end = parseDate(range.to);
    while (year < end.year || (year === end.year && month <= end.month)) {
      keys.push(`${year}-${String(month).padStart(2, '0')}`);
      month += 1;
      if (month === 13) {
        month = 1;
        year += 1;
      }
    }
    return keys;
  }
  const step = bucket === 'day' ? 1 : 7;
  for (let n = dayNumber(ownerBucketKey(range.from, bucket)); n <= last; n += step) {
    keys.push(fromDayNumber(n));
  }
  return keys;
}
