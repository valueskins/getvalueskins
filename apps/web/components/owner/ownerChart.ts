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

/** The width below which a chart is on a phone: fewer and smaller axis labels (DESIGN 5.13). */
export const OWNER_PHONE_QUERY = '(max-width: 767px)';

const AXIS_FILL = 'var(--hm-ink-3)';

/**
 * The axis settings of the time charts. On a phone the labels are 11 pixels, the first and the
 * last date always show with fewer between them, and the value axis has 4 ticks in a narrower band.
 */
export function ownerTimeAxes(phone: boolean, valueWidth: number) {
  return {
    x: {
      tick: { fontSize: phone ? 11 : 12, fill: AXIS_FILL },
      minTickGap: phone ? 40 : 24,
      interval: 'preserveStartEnd' as const,
    },
    y: {
      tick: { fontSize: phone ? 11 : 12, fill: AXIS_FILL },
      tickCount: phone ? 4 : 5,
      width: phone ? Math.round(valueWidth * 0.8) : valueWidth,
    },
  };
}

/** When one point of the series is: "on 9 Oct 2026", "in the week of 9 Oct 2026", "in Oct 2026". */
export function seriesWhen(start: string, bucket: 'day' | 'week' | 'month'): string {
  if (bucket === 'month') return `in ${seriesLabel(start, 'month', true)}`;
  const text = seriesLabel(start, 'day', true);
  return bucket === 'week' ? `in the week of ${text}` : `on ${text}`;
}

/**
 * One sentence on how a series moved from its first point to its last, for screen readers: "ValueSkins
 * revenue rose from ₹750 in Nov 2026 to ₹1,500 in Dec 2026." Nothing is added up.
 */
export function trendSentence(
  name: string,
  points: { start: string; value: number }[],
  bucket: 'day' | 'week' | 'month',
  format: (value: number) => string,
): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return `${name}: no data in this range.`;
  if (first === last)
    return `${name} was ${format(first.value)} ${seriesWhen(first.start, bucket)}.`;
  const from = `${format(first.value)} ${seriesWhen(first.start, bucket)}`;
  const to = `${format(last.value)} ${seriesWhen(last.start, bucket)}`;
  if (last.value === first.value) return `${name} stayed at ${from} and ${to}.`;
  return `${name} ${last.value > first.value ? 'rose' : 'fell'} from ${from} to ${to}.`;
}

/** The deal funnel in one sentence: "Of 10 deals created in the range, 3 reached Completed." */
export function funnelSentence(stages: { label: string; count: number }[]): string {
  const first = stages[0];
  const last = stages[stages.length - 1];
  if (!first || !last || first.count === 0) return 'No deals were created in this range.';
  const deals = first.count === 1 ? 'deal' : 'deals';
  return `Of ${first.count.toLocaleString('en-IN')} ${deals} created in the range, ${last.count.toLocaleString('en-IN')} reached ${last.label}.`;
}

/**
 * The biggest line of a breakdown: "Most creators: Pune, 7.", or with a tie "Most creators: Pune
 * and 2 more, 1 each.". Nothing is added up.
 */
export function breakdownSentence(noun: string, items: { label: string; count: number }[]): string {
  const most = Math.max(0, ...items.map((i) => i.count));
  const top = items.filter((i) => i.count === most && most > 0);
  const first = top[0];
  if (!first) return `No ${noun} yet.`;
  const count = most.toLocaleString('en-IN');
  return top.length === 1
    ? `Most ${noun}: ${first.label}, ${count}.`
    : `Most ${noun}: ${first.label} and ${top.length - 1} more, ${count} each.`;
}
