import { monthLabel } from './OwnerMoney';

/** A rate the API gives in percent, to one decimal: "42.5%". */
export const percentText = (rate: number): string => `${rate.toFixed(1)}%`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The label of one point of the owner series (SPEC 12a): a day "9 Oct", a week "9 Oct" (with
 * "Week of" in the long form), a month "Oct 2026". `long` adds the year, for tooltips and tables.
 */
export function seriesLabel(
  start: string,
  bucket: 'day' | 'week' | 'month',
  long: boolean,
): string {
  if (bucket === 'month') return monthLabel(start);
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  const text = `${d} ${MONTHS[m - 1]}${long ? ` ${y}` : ''}`;
  return bucket === 'week' && long ? `Week of ${text}` : text;
}
