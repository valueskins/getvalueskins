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

/** The /owner URL for a choice. All time is the bare /owner. */
export function ownerRangeHref(preset: OwnerRangePreset, custom?: OwnerDateRange): string {
  if (preset === 'all') return '/owner';
  const search = new URLSearchParams({ range: preset });
  if (preset === 'custom' && custom) {
    search.set('from', custom.from);
    search.set('to', custom.to);
  }
  return `/owner?${search.toString()}`;
}
