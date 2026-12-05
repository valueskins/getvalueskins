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
