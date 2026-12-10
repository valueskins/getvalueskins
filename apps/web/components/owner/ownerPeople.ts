import {
  OWNER_NOT_GIVEN,
  OWNER_OTHER_CITIES,
  type OwnerBreakdownItem,
  type OwnerUsersSummaryResponse,
} from '@valueskins/shared';
import { formatCount } from '@/lib/format';
import { seriesLabel } from './ownerChart';

export const PEOPLE_SEARCH_MAX = 40;
export const PEOPLE_CITY_MAX = 100;

/** What a search sends: no surrounding spaces, no leading @, at most 40 characters. */
export function cleanPeopleSearch(value: string): string {
  return value.trim().replace(/^@/, '').trim().slice(0, PEOPLE_SEARCH_MAX);
}

export function cleanCity(value: string): string {
  return value.trim().slice(0, PEOPLE_CITY_MAX);
}

/** The bar of every city after the top ones on the City chart. */
export const OTHER_CITY_LABEL = 'Other';

/**
 * The City chart (SPEC 12a): the `top` biggest cities, then every other city in one "Other" bar
 * (the API's "Other cities" included), then "Not given". Only counts of people are added here.
 */
export function groupTopCities(items: OwnerBreakdownItem[], top: number): OwnerBreakdownItem[] {
  const cities = items
    .filter((i) => i.label !== OWNER_OTHER_CITIES && i.label !== OWNER_NOT_GIVEN)
    .sort((a, b) => b.count - a.count);
  const other =
    cities.slice(top).reduce((n, i) => n + i.count, 0) +
    (items.find((i) => i.label === OWNER_OTHER_CITIES)?.count ?? 0);
  const notGiven = items.find((i) => i.label === OWNER_NOT_GIVEN)?.count ?? 0;
  return [
    ...cities.slice(0, top),
    ...(other > 0 ? [{ label: OTHER_CITY_LABEL, count: other }] : []),
    ...(notGiven > 0 ? [{ label: OWNER_NOT_GIVEN, count: notGiven }] : []),
  ];
}

/** "2 deleted accounts", or null when there are none (SPEC 12a: deleted accounts only as a count). */
export function deletedLine(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? '1 deleted account' : `${formatCount(count)} deleted accounts`;
}

export interface SignupPoint {
  key: string;
  label: string;
  longLabel: string;
  count: number;
}

/** The bars of a Sign-ups chart: one group's sign-ups at each point of the series. */
export function signupPoints(
  series: OwnerUsersSummaryResponse['series'],
  which: 'creators' | 'brands',
): SignupPoint[] {
  return series.points.map((p) => ({
    key: p.start,
    label: seriesLabel(p.start, series.bucket, false),
    longLabel: seriesLabel(p.start, series.bucket, true),
    count: p[which],
  }));
}
