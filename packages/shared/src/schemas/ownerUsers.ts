import { z } from 'zod';
import { USER_GENDERS } from '../enums.js';
import {
  ownerDateRangeShape,
  ownerDealRangeShape,
  ownerKindSchema,
  withOwnerDateRange,
} from './owner.js';

/** The owner creators and brands lists show 25 a page (SPEC 12a). */
export const OWNER_USERS_PAGE = 25;

/** Usernames are at most 30 characters; names and billing names can be a little longer. */
const OWNER_USERS_SEARCH_MAX = 40;
const OWNER_CITY_MAX = 100;

/** GET /api/owner/users/summary?from=&to= (SPEC 12a): the range is on the sign-up date. */
export const ownerUsersSummaryQuerySchema = withOwnerDateRange(
  z.object(ownerDateRangeShape).strict(),
);

export type OwnerUsersSummaryQuery = z.infer<typeof ownerUsersSummaryQuerySchema>;

/** A search text: trimmed, a leading `@` dropped, 1 to 40 characters. */
const searchText = z
  .string()
  .trim()
  .transform((v) => v.replace(/^@/, '').trim())
  .pipe(z.string().min(1).max(OWNER_USERS_SEARCH_MAX));

/**
 * How a people list is ordered (SPEC 12a). `newest` is the sign-up order and the default. The
 * others rank every account that matches the filters, biggest first, by a deal figure of the deal
 * type asked for. The CSV files keep the newest-first order and take no sort.
 */
export const OWNER_CREATOR_SORTS = ['newest', 'earned', 'completed'] as const;
export const OWNER_BRAND_SORTS = ['newest', 'spend'] as const;

export type OwnerCreatorSort = (typeof OWNER_CREATOR_SORTS)[number];
export type OwnerBrandSort = (typeof OWNER_BRAND_SORTS)[number];

/** The filters of the creators list, shared by the list and its CSV file (SPEC 12a). */
export const ownerCreatorFilterShape = {
  q: searchText.optional(),
  city: z.string().trim().min(1).max(OWNER_CITY_MAX).optional(),
  onboarded: z.enum(['true', 'false']).optional(),
};

/**
 * GET /api/owner/creators (SPEC 12a). `q` is part of the username or name, `city` matches ignoring
 * case and surrounding spaces, `onboarded` is the literal `true` or `false`. Paging is a cursor,
 * as in every list.
 */
export const ownerCreatorListQuerySchema = withOwnerDateRange(
  z
    .object({
      ...ownerDealRangeShape,
      ...ownerCreatorFilterShape,
      sort: z.enum(OWNER_CREATOR_SORTS).optional(),
      cursor: z.string().min(1).max(500).optional(),
    })
    .strict(),
);

export type OwnerCreatorListQuery = z.infer<typeof ownerCreatorListQuerySchema>;

/** The filter of the brands list, shared by the list and its CSV file (SPEC 12a). */
export const ownerBrandFilterShape = {
  q: searchText.optional(),
};

/** GET /api/owner/brands (SPEC 12a). `q` is part of the username, name or billing name. */
export const ownerBrandListQuerySchema = withOwnerDateRange(
  z
    .object({
      ...ownerDealRangeShape,
      ...ownerBrandFilterShape,
      sort: z.enum(OWNER_BRAND_SORTS).optional(),
      cursor: z.string().min(1).max(500).optional(),
    })
    .strict(),
);

export type OwnerBrandListQuery = z.infer<typeof ownerBrandListQuerySchema>;

const count = z.number().int().nonnegative();
const paise = z.number().int().nonnegative();

/** One line of a breakdown: a label and how many accounts it holds. */
/** The breakdown lines that are not a value of their own (SPEC 12a): the cities after the top ones, and no answer. */
export const OWNER_OTHER_CITIES = 'Other cities';
export const OWNER_NOT_GIVEN = 'Not given';

export const ownerBreakdownItemSchema = z.object({ label: z.string(), count });

export type OwnerBreakdownItem = z.infer<typeof ownerBreakdownItemSchema>;

const peopleTotals = {
  total: count,
  onboarded: count,
  emailVerified: count,
  active7Days: count,
  active30Days: count,
  /** Deleted accounts signed up in the range: a count only, never rows. */
  deleted: count,
};

export const ownerUsersSummaryResponseSchema = z.object({
  range: z.object({ from: z.string().nullable(), to: z.string().nullable() }),
  creators: z.object({
    ...peopleTotals,
    upiSaved: count,
    byCity: z.array(ownerBreakdownItemSchema),
    byGender: z.array(ownerBreakdownItemSchema),
    byAge: z.array(ownerBreakdownItemSchema),
    byFollowers: z.array(ownerBreakdownItemSchema),
  }),
  brands: z.object({
    ...peopleTotals,
    billingAdded: count,
    gstinAdded: count,
    /** Brands with at least one published deal that is not hidden, of every deal type. */
    postedDeal: count,
    byBillingState: z.array(ownerBreakdownItemSchema),
  }),
  /** Sign-ups per India Standard Time month, deleted accounts not counted. */
  months: z.array(
    z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), creators: count, brands: count }),
  ),
  /**
   * Sign-ups per day, week or month by the length of the range (the money series' rule), for the
   * Sign-ups charts. All time runs from the first sign-up to today. Deleted accounts not counted.
   */
  series: z.object({
    bucket: z.enum(['day', 'week', 'month']),
    points: z.array(z.object({ start: z.string(), creators: count, brands: count })),
  }),
});

export type OwnerUsersSummaryResponse = z.infer<typeof ownerUsersSummaryResponseSchema>;

/**
 * One creator of the owner list (SPEC 12a). The UPI ID is never here, only whether one is saved.
 */
export const ownerCreatorRowSchema = z.object({
  id: z.string(),
  username: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  emailVerified: z.boolean(),
  city: z.string().nullable(),
  /** The age today, worked out from the age given and when it was given. */
  age: z.number().int().nullable(),
  gender: z.enum(USER_GENDERS).nullable(),
  followers: z.number().int().nonnegative().nullable(),
  accountType: z.string().nullable(),
  joinedAt: z.string(),
  onboarded: z.boolean(),
  lastActiveAt: z.string().nullable(),
  upiSaved: z.boolean(),
  applicationsSent: count,
  dealsConfirmed: count,
  dealsCompleted: count,
  totalEarnedPaise: paise,
  amountOwedPaise: paise,
});

export type OwnerCreatorRow = z.infer<typeof ownerCreatorRowSchema>;

export const ownerCreatorListResponseSchema = z.object({
  /** The deal type the deal columns (confirmed, completed, earned, owed) were computed for. */
  kind: ownerKindSchema,
  items: z.array(ownerCreatorRowSchema),
  nextCursor: z.string().nullable(),
  /** Every creator that matches the filters, on every page. */
  total: count,
});

export type OwnerCreatorListResponse = z.infer<typeof ownerCreatorListResponseSchema>;

/** One brand of the owner list (SPEC 12a). */
export const ownerBrandRowSchema = z.object({
  id: z.string(),
  username: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  emailVerified: z.boolean(),
  billingName: z.string().nullable(),
  billingState: z.string().nullable(),
  gstin: z.string().nullable(),
  website: z.string().nullable(),
  joinedAt: z.string(),
  onboarded: z.boolean(),
  lastActiveAt: z.string().nullable(),
  dealsPosted: count,
  dealsFeePaid: count,
  dealsCompleted: count,
  dealsCancelled: count,
  /** The budgets of the deals whose fee was paid. The ValueSkins fee is inside the budget. */
  totalSpendPaise: paise,
  /** The ValueSkins fee with GST on those deals. */
  feesPaidPaise: paise,
});

export type OwnerBrandRow = z.infer<typeof ownerBrandRowSchema>;

export const ownerBrandListResponseSchema = z.object({
  /** The deal type the deal columns (posted, fee paid, spend, fees) were computed for. */
  kind: ownerKindSchema,
  items: z.array(ownerBrandRowSchema),
  nextCursor: z.string().nullable(),
  total: count,
});

export type OwnerBrandListResponse = z.infer<typeof ownerBrandListResponseSchema>;
