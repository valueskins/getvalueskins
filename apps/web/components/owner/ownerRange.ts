import {
  OWNER_RANGE_PRESETS,
  isOwnerCalendarDate,
  ownerPresetDates,
  type OwnerDateRange,
  type OwnerRangePreset,
} from '@valueskins/shared';

export const OWNER_RANGE_LABELS: Record<OwnerRangePreset, string> = {
  'this-month': 'This month',
  'last-month': 'Last month',
  'last-90-days': 'Last 90 days',
  all: 'All time',
  custom: 'Custom',
};

/** What the page URL says: `?range=last-month`, or `?range=custom&from=&to=`. */
export interface OwnerRangeChoice {
  preset: OwnerRangePreset;
  /** The India Standard Time dates the preset stands for today, or null for all time. */
  range: OwnerDateRange | null;
}

function isPreset(value: string | null | undefined): value is OwnerRangePreset {
  return (OWNER_RANGE_PRESETS as readonly string[]).includes(value ?? '');
}

/**
 * The range in the page URL. Anything missing or wrong is all time, the default, so an old or
 * edited link still opens the page.
 */
export function readOwnerRange(params: URLSearchParams | null, now: Date): OwnerRangeChoice {
  const preset = params?.get('range');
  if (!isPreset(preset) || preset === 'all') return { preset: 'all', range: null };
  if (preset !== 'custom') return { preset, range: ownerPresetDates(preset, now) };
  const from = params?.get('from') ?? '';
  const to = params?.get('to') ?? '';
  if (isOwnerCalendarDate(from) && isOwnerCalendarDate(to) && from <= to) {
    return { preset, range: { from, to } };
  }
  return { preset: 'all', range: null };
}

/** The six tabs of the owner dashboard (SPEC 12a), in sidebar order. */
export const OWNER_TABS = [
  { href: '/owner', label: 'Overview' },
  { href: '/owner/money', label: 'Money' },
  { href: '/owner/deals', label: 'Deals' },
  { href: '/owner/creators', label: 'Creators' },
  { href: '/owner/brands', label: 'Brands' },
  { href: '/owner/health', label: 'Health' },
] as const;

/** The deal, creator and brand list filters kept in the page URL next to the range (SPEC 12a). */
const FILTER_KEYS = ['status', 'q', 'hidden', 'cq', 'city', 'onboarded', 'bq'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function href(pathname: string, search: URLSearchParams): string {
  const qs = search.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/**
 * The URL of `pathname` for a range choice, keeping the list filters of `current`. All time with
 * no filter is the bare path.
 */
export function ownerRangeHref(
  preset: OwnerRangePreset,
  custom: OwnerDateRange | undefined,
  current: URLSearchParams | null | undefined,
  pathname: string,
): string {
  const search = new URLSearchParams();
  if (preset !== 'all') search.set('range', preset);
  if (preset === 'custom' && custom) {
    search.set('from', custom.from);
    search.set('to', custom.to);
  }
  for (const key of FILTER_KEYS) {
    const value = current?.get(key);
    if (value) search.set(key, value);
  }
  return href(pathname, search);
}

/** `pathname` with some list filters changed (an empty value removes one), range kept. */
export function ownerFilterHref(
  current: URLSearchParams | null,
  changes: Partial<Record<FilterKey, string>>,
  pathname: string,
): string {
  const search = new URLSearchParams(current?.toString() ?? '');
  for (const [key, value] of Object.entries(changes)) {
    if (value) search.set(key, value);
    else search.delete(key);
  }
  return href(pathname, search);
}

/** A tab's URL: the range travels with the owner from tab to tab, the list filters do not. */
export function ownerTabHref(pathname: string, current: URLSearchParams | null): string {
  const search = new URLSearchParams();
  for (const key of ['range', 'from', 'to']) {
    const value = current?.get(key);
    if (value) search.set(key, value);
  }
  return href(pathname, search);
}

/** A deal's drawer address on the Deals tab, keeping the range and the filters on screen. */
export function ownerDealHref(id: string, current: URLSearchParams | null): string {
  return href(`/owner/deals/${id}`, new URLSearchParams(current?.toString() ?? ''));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parts(date: string) {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { y, m, d };
}

function toDate(y: number, m: number, d: number): string {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * The period a range is compared with, as India Standard Time calendar dates. This month is
 * compared with the same days of the month before; last month with the month before it; every
 * other range (last 90 days, custom) with the equal-length period just before it. All time has none.
 */
export function ownerPreviousRange(choice: OwnerRangeChoice): OwnerDateRange | null {
  const range = choice.range;
  if (!range) return null;
  const from = parts(range.from);
  const to = parts(range.to);
  if (choice.preset === 'this-month' || choice.preset === 'last-month') {
    const py = from.m === 1 ? from.y - 1 : from.y;
    const pm = from.m === 1 ? 12 : from.m - 1;
    const last = daysInMonth(py, pm);
    const toDay = choice.preset === 'last-month' ? last : Math.min(to.d, last);
    return { from: toDate(py, pm, 1), to: toDate(py, pm, toDay) };
  }
  const length =
    Math.round((Date.UTC(to.y, to.m - 1, to.d) - Date.UTC(from.y, from.m - 1, from.d)) / 86400000) +
    1;
  return {
    from: toDate(from.y, from.m, from.d - length),
    to: toDate(from.y, from.m, from.d - 1),
  };
}

/** "1 to 6 Dec 2026", "28 Nov to 3 Dec 2026" or "30 Dec 2025 to 2 Jan 2026". */
export function shortRangeText(range: OwnerDateRange): string {
  const a = parts(range.from);
  const b = parts(range.to);
  const end = `${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  if (range.from === range.to) return end;
  if (a.y !== b.y) return `${a.d} ${MONTHS[a.m - 1]} ${a.y} to ${end}`;
  if (a.m !== b.m) return `${a.d} ${MONTHS[a.m - 1]} to ${end}`;
  return `${a.d} to ${end}`;
}

/** The top bar's line: "1 to 6 Dec 2026 compared with 1 to 6 Nov 2026", or "All time". */
export function ownerComparisonText(choice: OwnerRangeChoice): string {
  const previous = ownerPreviousRange(choice);
  if (!choice.range || !previous) return 'All time';
  return `${shortRangeText(choice.range)} compared with ${shortRangeText(previous)}`;
}
