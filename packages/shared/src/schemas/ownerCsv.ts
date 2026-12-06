import { z } from 'zod';
import { ownerDateRangeShape, ownerDealFilterShape, withOwnerDateRange } from './owner.js';
import { ownerBrandFilterShape, ownerCreatorFilterShape } from './ownerUsers.js';

/** The four tables of the owner page that can be downloaded as a CSV file (SPEC 12a). */
export const OWNER_CSV_SECTIONS = ['deals', 'months', 'creators', 'brands'] as const;

export type OwnerCsvSection = (typeof OWNER_CSV_SECTIONS)[number];

/** A file stops here: a larger one is refused and the owner is asked to narrow the range (SPEC 12a). */
export const OWNER_CSV_MAX_ROWS = 20_000;

/**
 * The file name of a download: `valueskins-<section>-<from>-<to>.csv`, or `valueskins-<section>-all-time.csv`
 * for all time. The API sets it and the web page uses the same function, because a browser on another
 * origin cannot read the header.
 */
export function ownerCsvFilename(
  section: OwnerCsvSection,
  range: { from: string; to: string } | null,
): string {
  return range
    ? `valueskins-${section}-${range.from}-${range.to}.csv`
    : `valueskins-${section}-all-time.csv`;
}

/** GET /api/owner/export/deals: the filters of the deal table on screen, without a cursor. */
export const ownerExportDealsQuerySchema = withOwnerDateRange(
  z.object({ ...ownerDateRangeShape, ...ownerDealFilterShape }).strict(),
);

/** GET /api/owner/export/months: the range of the money numbers. */
export const ownerExportMonthsQuerySchema = withOwnerDateRange(
  z.object(ownerDateRangeShape).strict(),
);

/** GET /api/owner/export/creators: the filters of the creators list on screen, without a cursor. */
export const ownerExportCreatorsQuerySchema = withOwnerDateRange(
  z.object({ ...ownerDateRangeShape, ...ownerCreatorFilterShape }).strict(),
);

/** GET /api/owner/export/brands: the filters of the brands list on screen, without a cursor. */
export const ownerExportBrandsQuerySchema = withOwnerDateRange(
  z.object({ ...ownerDateRangeShape, ...ownerBrandFilterShape }).strict(),
);
