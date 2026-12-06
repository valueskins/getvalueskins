/**
 * The age and follower bands of the owner page's creators section (SPEC 12a). One place for the
 * numbers, used by the API's queries and the web's labels. Every band includes its lower number
 * and goes up to, not including, the next band's lower number, so no value is in two bands.
 */

export interface OwnerBand {
  /** A stable name used in code and tests. */
  key: string;
  label: string;
  /** The lowest value in the band. */
  min: number;
  /** The highest value in the band, or null for the last band. */
  max: number | null;
}

export const OWNER_AGE_BANDS: readonly OwnerBand[] = [
  { key: 'age-18-24', label: '18 to 24', min: 18, max: 24 },
  { key: 'age-25-34', label: '25 to 34', min: 25, max: 34 },
  { key: 'age-35-44', label: '35 to 44', min: 35, max: 44 },
  { key: 'age-45-up', label: '45 and over', min: 45, max: null },
];

export const OWNER_FOLLOWER_BANDS: readonly OwnerBand[] = [
  { key: 'followers-0', label: 'Under 10,000', min: 0, max: 9_999 },
  { key: 'followers-10k', label: '10,000 to 49,999', min: 10_000, max: 49_999 },
  { key: 'followers-50k', label: '50,000 to 99,999', min: 50_000, max: 99_999 },
  { key: 'followers-100k', label: '100,000 to 499,999', min: 100_000, max: 499_999 },
  { key: 'followers-500k', label: '500,000 and over', min: 500_000, max: null },
];

/** The band that holds `value`, or null when it is below the first band (or not a whole number). */
export function ownerBandOf(bands: readonly OwnerBand[], value: number): OwnerBand | null {
  if (!Number.isSafeInteger(value)) return null;
  return bands.find((b) => value >= b.min && (b.max === null || value <= b.max)) ?? null;
}
