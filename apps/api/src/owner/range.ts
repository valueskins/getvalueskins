import { todayIST, type OwnerDateRange } from '@valueskins/shared';

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A range as instants: from `start` (included) up to `end` (not included). Null for all time. */
export interface OwnerRangeInstants {
  start: Date;
  end: Date;
}

/** 00:00 India Standard Time on a `YYYY-MM-DD` calendar date. */
function startOfDayIST(date: string): Date {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day) - IST_OFFSET_MS);
}

/**
 * The one helper every owner number uses to turn a range into instants (SPEC 12a). `start` is
 * 00:00 India Standard Time on `from`, `end` is 00:00 India Standard Time on the day after `to`, so
 * the last second of `to` is in and the first second of the next day is out. All time is null.
 * The dates must already be valid (the shared query schema checks them).
 */
export function ownerRangeInstants(range: OwnerDateRange | null): OwnerRangeInstants | null {
  if (!range) return null;
  return {
    start: startOfDayIST(range.from),
    end: new Date(startOfDayIST(range.to).getTime() + DAY_MS),
  };
}

/** The India Standard Time month, `YYYY-MM`, that contains `instant`. */
export function istMonthOf(instant: Date): string {
  return todayIST(instant).slice(0, 7);
}

/** Every `YYYY-MM` month from `first` to `last`, both included; empty when `first` is after `last`. */
export function monthsBetween(first: string, last: string): string[] {
  const months: string[] = [];
  let [year, month] = first.split('-').map(Number) as [number, number];
  const [lastYear, lastMonth] = last.split('-').map(Number) as [number, number];
  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    months.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return months;
}
