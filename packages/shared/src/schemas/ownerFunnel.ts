import { z } from 'zod';
import { roundHalfUp } from '../money.js';
import {
  ownerDealRangeShape,
  ownerKindSchema,
  type OwnerKindFilter,
  withOwnerDateRange,
} from './owner.js';

/** Each leaderboard shows this many rows (SPEC 12a). */
export const OWNER_LEADERBOARD_ROWS = 10;

/**
 * Every stage a deal of any kind can pass, in the order a deal moves through them (SPEC 12a). A
 * funnel shows only the stages of its deal type, `ownerFunnelStagesFor`. A deal counts at every
 * stage it ever reached. Cancelled is not a stage of this chain; it is shown apart.
 */
export const OWNER_FUNNEL_STAGES = [
  { key: 'DRAFTED', label: 'Drafted' },
  { key: 'PUBLISHED', label: 'Published' },
  { key: 'APPLIED', label: 'Got at least one application' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'FEE_PAID', label: 'Fee paid' },
  { key: 'ADVANCE_CONFIRMED', label: 'Advance confirmed' },
  { key: 'PRODUCT_RECEIVED', label: 'Products received' },
  { key: 'CONTENT_UPLOADED', label: 'Content uploaded' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'COMPLETED', label: 'Completed' },
] as const;

export type OwnerFunnelStage = (typeof OWNER_FUNNEL_STAGES)[number];
export type OwnerFunnelStageKey = OwnerFunnelStage['key'];

/**
 * The stages of the funnel for a deal type (SPEC 12a). The common stages are Drafted, Published, Got
 * at least one application, Confirmed, Fee paid, Content uploaded, Approved and Completed. Advance
 * confirmed is a stage only for normal (`PAID`) deals, and Products received only for products
 * deals. `ALL` and the location kind have the common stages alone. A barter deal that completes
 * with nothing owed skips Approved but still counts at it, as every deal counts at the stages
 * before one it reached.
 */
export function ownerFunnelStagesFor(kind: OwnerKindFilter): readonly OwnerFunnelStage[] {
  return OWNER_FUNNEL_STAGES.filter(({ key }) => {
    if (key === 'ADVANCE_CONFIRMED') return kind === 'PAID';
    if (key === 'PRODUCT_RECEIVED') return kind === 'BARTER_PRODUCTS';
    return true;
  });
}

export const OWNER_FUNNEL_STAGE_KEYS = OWNER_FUNNEL_STAGES.map((s) => s.key) as [
  OwnerFunnelStageKey,
  ...OwnerFunnelStageKey[],
];

/**
 * The stage a cancelled deal was cancelled from, in the order of a deal's life. "Unknown" is a
 * cancelled deal with no cancel event to read it from.
 */
export const OWNER_CANCELLED_FROM = [
  { key: 'OPEN', label: 'Published, no creator confirmed' },
  { key: 'CONFIRMED', label: 'Confirmed, fee not paid' },
  { key: 'COMMISSION_PAID', label: 'Fee paid, advance not confirmed' },
  { key: 'ADVANCE_PAID', label: 'Advance confirmed, no content yet' },
  { key: 'PRODUCT_RECEIVED', label: 'Products received, no content yet' },
  { key: 'CONTENT_UPLOADED', label: 'Content uploaded' },
  { key: 'REVISION_REQUESTED', label: 'Revision requested' },
  { key: 'APPROVED', label: 'Approved, final not confirmed' },
  { key: 'UNKNOWN', label: 'Unknown' },
] as const;

export type OwnerCancelledFromKey = (typeof OWNER_CANCELLED_FROM)[number]['key'];

export const OWNER_CANCELLED_FROM_KEYS = OWNER_CANCELLED_FROM.map((s) => s.key) as [
  OwnerCancelledFromKey,
  ...OwnerCancelledFromKey[],
];

/**
 * The share of `earlier` that went on to `later`, as a whole percentage rounded half up, or null
 * when nothing reached the earlier stage. Counts only, never money.
 */
export function conversionPercent(later: number, earlier: number): number | null {
  if (earlier === 0) return null;
  return roundHalfUp(later * 100, earlier);
}

/** `total / count` to one decimal place (half up), or null when there is nothing to average. */
export function averageToTenth(total: number, count: number): number | null {
  if (count === 0) return null;
  return roundHalfUp(total * 10, count) / 10;
}

/**
 * Standard competition ranks for rows already in their final order: equal values share a rank and
 * the next rank skips ("1, 2, 2, 4"). The order of the rows is not changed.
 */
export function withCompetitionRanks<T>(
  rows: readonly T[],
  value: (row: T) => number,
): Array<T & { rank: number }> {
  const ranked: Array<T & { rank: number }> = [];
  let previous: number | null = null;
  let rank = 0;
  rows.forEach((row, index) => {
    const v = value(row);
    if (previous === null || v !== previous) rank = index + 1;
    previous = v;
    ranked.push({ ...row, rank });
  });
  return ranked;
}

const count = z.number().int().nonnegative();
const paise = z.number().int().nonnegative();

/** GET /api/owner/funnel?from=&to=&kind= (SPEC 12a): the range is on the date the deal was created. */
export const ownerFunnelQuerySchema = withOwnerDateRange(z.object(ownerDealRangeShape).strict());

export type OwnerFunnelQuery = z.infer<typeof ownerFunnelQuerySchema>;

/** GET /api/owner/leaderboards?from=&to= (SPEC 12a): the range is on the date the fee was paid. */
export const ownerLeaderboardsQuerySchema = withOwnerDateRange(
  z.object(ownerDealRangeShape).strict(),
);

export type OwnerLeaderboardsQuery = z.infer<typeof ownerLeaderboardsQuerySchema>;

const rangeSchema = z.object({ from: z.string().nullable(), to: z.string().nullable() });

export const ownerFunnelStageSchema = z.object({
  key: z.enum(OWNER_FUNNEL_STAGE_KEYS),
  label: z.string(),
  count,
  /** Share of the stage before it that reached this one; null for the first stage or an empty one. */
  conversionPercent: z.number().int().nonnegative().nullable(),
});

export const ownerFunnelResponseSchema = z.object({
  /** The deal type the funnel was computed for; `stages` are that type's stages, in order. */
  kind: ownerKindSchema,
  range: rangeSchema,
  stages: z.array(ownerFunnelStageSchema),
  cancelled: z.object({
    total: count,
    byStage: z.array(
      z.object({ key: z.enum(OWNER_CANCELLED_FROM_KEYS), label: z.string(), count }),
    ),
  }),
  averages: z.object({
    /** Applications for each published deal, to one decimal; null when nothing was published. */
    applicationsPerPublishedDeal: z.number().nonnegative().nullable(),
    /** Revision requests for each deal that reached content uploaded; null when none did. */
    revisionRequestsPerDeal: z.number().nonnegative().nullable(),
    /** Average days between each pair of neighbouring stages, over the deals that reached both. */
    daysBetweenStages: z.array(
      z.object({
        from: z.enum(OWNER_FUNNEL_STAGE_KEYS),
        to: z.enum(OWNER_FUNNEL_STAGE_KEYS),
        days: z.number().nonnegative().nullable(),
        /** Average and median hours between the pair, to one decimal; null with no deals. */
        averageHours: z.number().nonnegative().nullable(),
        medianHours: z.number().nonnegative().nullable(),
        deals: count,
      }),
    ),
  }),
});

export type OwnerFunnelResponse = z.infer<typeof ownerFunnelResponseSchema>;

/** A person on a leaderboard. A deleted person has no username and gets no link. */
const person = {
  rank: z.number().int().positive(),
  id: z.string(),
  username: z.string().nullable(),
};

export const ownerLeaderboardMoneyRowSchema = z.object({ ...person, amountPaise: paise });
export const ownerLeaderboardCountRowSchema = z.object({ ...person, count });
export const ownerLeaderboardCityRowSchema = z.object({
  rank: z.number().int().positive(),
  city: z.string(),
  count,
});

export const ownerLeaderboardsResponseSchema = z.object({
  kind: ownerKindSchema,
  range: rangeSchema,
  brandsBySpend: z.array(ownerLeaderboardMoneyRowSchema),
  brandsByDeals: z.array(ownerLeaderboardCountRowSchema),
  creatorsByEarnings: z.array(ownerLeaderboardMoneyRowSchema),
  creatorsByCompletedDeals: z.array(ownerLeaderboardCountRowSchema),
  citiesByCompletedDeals: z.array(ownerLeaderboardCityRowSchema),
});

export type OwnerLeaderboardsResponse = z.infer<typeof ownerLeaderboardsResponseSchema>;
export type OwnerLeaderboardMoneyRow = z.infer<typeof ownerLeaderboardMoneyRowSchema>;
export type OwnerLeaderboardCountRow = z.infer<typeof ownerLeaderboardCountRowSchema>;
export type OwnerLeaderboardCityRow = z.infer<typeof ownerLeaderboardCityRowSchema>;
