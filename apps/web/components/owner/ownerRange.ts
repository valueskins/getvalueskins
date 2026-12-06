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

/** The deal, creator and brand list filters kept in the page URL next to the range (SPEC 12a). */
const FILTER_KEYS = ['status', 'q', 'hidden', 'cq', 'city', 'onboarded', 'bq'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function href(search: URLSearchParams): string {
  const qs = search.toString();
  return qs ? `/owner?${qs}` : '/owner';
}

/**
 * The /owner URL for a range choice, keeping the deal table filters of `current`. All time with
 * no filter is the bare /owner.
 */
export function ownerRangeHref(
  preset: OwnerRangePreset,
  custom?: OwnerDateRange,
  current?: URLSearchParams | null,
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
  return href(search);
}

/** The /owner URL with some deal table filters changed (an empty value removes one), range kept. */
export function ownerFilterHref(
  current: URLSearchParams | null,
  changes: Partial<Record<FilterKey, string>>,
): string {
  const search = new URLSearchParams(current?.toString() ?? '');
  for (const [key, value] of Object.entries(changes)) {
    if (value) search.set(key, value);
    else search.delete(key);
  }
  return href(search);
}
