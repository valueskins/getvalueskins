import { z } from 'zod';
import { DEAL_STATUSES } from '../dealStateMachine.js';
import {
  DEAL_KINDS,
  INVOICE_KINDS,
  PRODUCT_DISPOSITIONS,
  RETURN_STATUSES,
  SHIPMENT_STATUSES,
} from '../enums.js';
import { isOwnerCalendarDate } from '../ownerRange.js';
import { adminEmailSchema, adminPaymentSchema } from './admin.js';
import { dealShippingAddressSchema, returnViewSchema, shipmentViewSchema } from './barter.js';
import { directPaymentViewSchema } from './directPayment.js';
import { disputeViewSchema } from './dispute.js';
import { dealEventSchema } from './documents.js';

/** The address typed on /owner/login. Surrounding spaces are dropped; case is ignored on comparison. */
const ownerEmail = z.string().trim().max(320).email();

/** POST /api/owner/login/code (SPEC 12a) */
export const ownerLoginCodeSchema = z
  .object({
    email: ownerEmail,
  })
  .strict();

export type OwnerLoginCodeInput = z.infer<typeof ownerLoginCodeSchema>;

/** POST /api/owner/login/verify (SPEC 12a) */
export const ownerLoginVerifySchema = z
  .object({
    email: ownerEmail,
    code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits'),
  })
  .strict();

export type OwnerLoginVerifyInput = z.infer<typeof ownerLoginVerifySchema>;

/** The answer of every owner route that has nothing else to say (SPEC 12a). */
export interface OwnerOkResponse {
  ok: true;
  message?: string;
}

/** An India Standard Time calendar date on the owner page: a real `YYYY-MM-DD` date. */
const ownerDate = z
  .string()
  .refine(isOwnerCalendarDate, { message: 'Enter a real date as YYYY-MM-DD' });

/** Both dates, both included, or neither for all time; `from` may not be after `to`. */
export function withOwnerDateRange<T extends z.ZodType<{ from?: string; to?: string }>>(schema: T) {
  return schema
    .refine((q) => (q.from === undefined) === (q.to === undefined), {
      message: 'Give both dates, or neither for all time',
      path: ['to'],
    })
    .refine((q) => q.from === undefined || q.to === undefined || q.from <= q.to, {
      message: 'The start date must be on or before the end date',
      path: ['to'],
    });
}

export const ownerDateRangeShape = {
  from: ownerDate.optional(),
  to: ownerDate.optional(),
};

/**
 * The deal type filter (SPEC 12a): every deal, or one kind. `ALL` is the default. One definition, used
 * by every owner query that reads deals; the queries that are not about deals (the sign-up counts, the
 * settlements) do not take it.
 */
export const OWNER_KIND_FILTERS = ['ALL', ...DEAL_KINDS] as const;
export type OwnerKindFilter = (typeof OWNER_KIND_FILTERS)[number];
export const ownerKindSchema = z.enum(OWNER_KIND_FILTERS);
export const ownerKindShape = { kind: ownerKindSchema.optional() };

/** The range and the deal type, for every owner query that reads deals. */
export const ownerDealRangeShape = { ...ownerDateRangeShape, ...ownerKindShape };

/** The filter a query asked for: `ALL` when it gave none. */
export function ownerKindOf(query: { kind?: OwnerKindFilter | undefined }): OwnerKindFilter {
  return query.kind ?? 'ALL';
}

/** GET /api/owner/summary?from=&to=&kind= (SPEC 12a). */
export const ownerSummaryQuerySchema = withOwnerDateRange(z.object(ownerDealRangeShape).strict());

export type OwnerSummaryQuery = z.infer<typeof ownerSummaryQuerySchema>;

const paise = z.number().int().nonnegative();

/**
 * A Razorpay figure on the owner page (SPEC 12a): null when Razorpay data could not be loaded,
 * never shown as zero.
 */
const razorpayPaise = paise.nullable();

/** Net to ValueSkins: the fee before GST minus Razorpay's fees. It may be negative. Null as above. */
const netPaise = z.number().int().nullable();

/** One India Standard Time month of the owner summary (SPEC 12a). */
export const ownerSummaryMonthSchema = z.object({
  /** `YYYY-MM` in India Standard Time. */
  month: z.string().regex(/^\d{4}-\d{2}$/),
  paidDeals: z.number().int().nonnegative(),
  totalDealValuePaise: paise,
  creatorsEarnedPaise: paise,
  revenuePaise: paise,
  gstPaise: paise,
  razorpayFeesPaise: razorpayPaise,
  netPaise,
});

export type OwnerSummaryMonth = z.infer<typeof ownerSummaryMonthSchema>;

/** A percentage to one decimal; null when there is nothing to divide by. */
const percentTenth = z.number().nonnegative().nullable();

/** Deals counted by kind. The three add up to the deals counted. */
export const ownerDealsByKindSchema = z.object({
  PAID: z.number().int().nonnegative(),
  BARTER_LOCATION: z.number().int().nonnegative(),
  BARTER_PRODUCTS: z.number().int().nonnegative(),
});

export type OwnerDealsByKind = z.infer<typeof ownerDealsByKindSchema>;

/**
 * The headline numbers of one period (SPEC 12a). `netRevenuePaise` is the fee before GST minus
 * Razorpay's fees, or null when Razorpay data could not be loaded. `takeRatePercent` is the take
 * rate of normal (`PAID`) deals only: their revenue over their total deal value, null when there
 * are none. `takeRateAllPercent` is revenue over total deal value of every deal in the period (the
 * kind filter's deals). `completionRatePercent` is, of the deals published in the period, the share
 * that reached Completed, null when none were published.
 */
export const ownerPeriodNumbersSchema = z.object({
  netRevenuePaise: netPaise,
  /** The fee before GST, the GST on it, and Razorpay's fees (null when they could not be loaded). */
  revenuePaise: paise,
  gstPaise: paise,
  razorpayFeesPaise: razorpayPaise,
  totalDealValuePaise: paise,
  paidDeals: z.number().int().nonnegative(),
  dealsByKind: ownerDealsByKindSchema,
  takeRatePercent: percentTenth,
  takeRateAllPercent: percentTenth,
  completionRatePercent: percentTenth,
});

export type OwnerPeriodNumbers = z.infer<typeof ownerPeriodNumbersSchema>;

/** One point of a trend series. Empty days, weeks and months are 0, never missing (SPEC 12a). */
export const ownerSeriesPointSchema = z.object({
  /** `YYYY-MM-DD` (the Monday for a week) or `YYYY-MM` for a month, in India Standard Time. */
  start: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/),
  paidDeals: z.number().int().nonnegative(),
  totalDealValuePaise: paise,
  revenuePaise: paise,
  gstPaise: paise,
  creatorsEarnedPaise: paise,
  netRevenuePaise: netPaise,
  takeRatePercent: percentTenth,
  takeRateAllPercent: percentTenth,
  completionRatePercent: percentTenth,
});

export type OwnerSeriesPoint = z.infer<typeof ownerSeriesPointSchema>;

/** The money cards and the months of GET /api/owner/summary. Definitions in SPEC 12a. */
export const ownerSummaryResponseSchema = z.object({
  /** The deal type every number below was computed for. */
  kind: ownerKindSchema,
  range: z.object({ from: z.string().nullable(), to: z.string().nullable() }),
  cards: z.object({
    /** Deals whose ValueSkins fee was paid, of every kind. */
    paidDeals: z.number().int().nonnegative(),
    /** The same deals by kind. The three add up to `paidDeals`. */
    dealsByKind: ownerDealsByKindSchema,
    totalDealValuePaise: paise,
    creatorsEarnedPaise: paise,
    revenuePaise: paise,
    gstPaise: paise,
    brandsPaidPaise: paise,
    averageBudgetPaise: paise,
    averageFeePaise: paise,
    cancelledAfterFeeCount: z.number().int().nonnegative(),
    /** Razorpay's fees on the captured fee payments, including Razorpay's own GST. */
    razorpayFeesPaise: razorpayPaise,
    /** `revenuePaise` minus `razorpayFeesPaise`. */
    netPaise,
  }),
  months: z.array(ownerSummaryMonthSchema),
  /** The period compared with; null for all time, which has none. */
  previousRange: z.object({ from: z.string(), to: z.string() }).nullable(),
  /** The headline numbers for the range. */
  current: ownerPeriodNumbersSchema,
  /** The same numbers for the previous period; null for all time. */
  previous: ownerPeriodNumbersSchema.nullable(),
  /** The numbers over the range, one point per day, week or month. */
  series: z.object({
    bucket: z.enum(['day', 'week', 'month']),
    points: z.array(ownerSeriesPointSchema),
  }),
});

export type OwnerSummaryResponse = z.infer<typeof ownerSummaryResponseSchema>;

/** The owner deal table shows 25 deals a page (SPEC 12a). */
export const OWNER_DEALS_PAGE = 25;

/** Usernames are at most 30 characters on Instagram, and short ids are 8. */
const OWNER_DEAL_SEARCH_MAX = 30;

/** The filters of the deal list, shared by the list and its CSV file (SPEC 12a). */
export const ownerDealFilterShape = {
  status: z.enum(DEAL_STATUSES).optional(),
  q: z
    .string()
    .trim()
    .transform((v) => v.replace(/^@/, '').trim())
    .pipe(z.string().min(1).max(OWNER_DEAL_SEARCH_MAX))
    .optional(),
  showHidden: z.enum(['true', 'false']).optional(),
};

/**
 * GET /api/owner/deals (SPEC 12a): the range is on the deal's creation date. `q` is a short id
 * prefix or part of the brand's or creator's username; a leading `@` is ignored. `showHidden` is
 * the literal `true` or `false`.
 */
export const ownerDealListQuerySchema = withOwnerDateRange(
  z
    .object({
      ...ownerDealRangeShape,
      ...ownerDealFilterShape,
      /** Only one creator's deals, or one brand's, for the people drawers. Not in the CSV. */
      creatorId: z.string().uuid().optional(),
      brandId: z.string().uuid().optional(),
      cursor: z.string().min(1).max(500).optional(),
    })
    .strict(),
);

export type OwnerDealListQuery = z.infer<typeof ownerDealListQuerySchema>;

const nullablePaise = paise.nullable();

/** One row of the owner deal table, and the top of the owner deal page (SPEC 12a). */
export const ownerDealRowSchema = z.object({
  id: z.string(),
  shortId: z.string(),
  /** Null for a draft saved without a title. */
  title: z.string().nullable(),
  status: z.enum(DEAL_STATUSES),
  hidden: z.boolean(),
  hiddenAt: z.string().nullable(),
  brand: z.object({
    /** The Instagram username, or "Deleted user". */
    username: z.string(),
    name: z.string().nullable(),
    billingName: z.string().nullable(),
    gstin: z.string().nullable(),
  }),
  creator: z
    .object({
      username: z.string(),
      name: z.string().nullable(),
    })
    .nullable(),
  applicationCount: z.number().int().nonnegative(),
  kind: z.enum(DEAL_KINDS),
  /** Products deals: keep or return. Null for every other kind. */
  productDisposition: z.enum(PRODUCT_DISPOSITIONS).nullable(),
  /** How many product lines a products deal has; 0 for every other kind. */
  productLineCount: z.number().int().nonnegative(),
  /** Products deals only: where the latest shipment and the latest return stand. Else null. */
  latestShipmentStatus: z.enum(SHIPMENT_STATUSES).nullable(),
  latestReturnStatus: z.enum(RETURN_STATUSES).nullable(),
  /** A draft's budget may be empty, and its breakdown is empty until it is published. */
  budgetPaise: nullablePaise,
  creatorAmountPaise: nullablePaise,
  advancePaise: nullablePaise,
  finalPaise: nullablePaise,
  commissionBasePaise: nullablePaise,
  commissionGstPaise: nullablePaise,
  commissionTotalPaise: nullablePaise,
  createdAt: z.string(),
  publishedAt: z.string().nullable(),
  confirmedAt: z.string().nullable(),
  commissionPaidAt: z.string().nullable(),
  advancePaidAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  invoices: z.array(z.object({ kind: z.enum(INVOICE_KINDS), number: z.string() })),
  /**
   * Razorpay's fee on the deal's captured ValueSkins fee payment, including Razorpay's GST, and the
   * fee before GST minus it. Both null when no fee was paid, or when it could not be loaded; then
   * `razorpayFeeUnavailable` is true.
   */
  razorpayFeePaise: nullablePaise,
  netPaise,
  razorpayFeeUnavailable: z.boolean(),
});

export type OwnerDealRow = z.infer<typeof ownerDealRowSchema>;

export const ownerDealListResponseSchema = z.object({
  /** The deal type the list was filtered by. */
  kind: ownerKindSchema,
  items: z.array(ownerDealRowSchema),
  nextCursor: z.string().nullable(),
  /** Every deal that matches the filters, on every page. */
  total: z.number().int().nonnegative(),
});

export type OwnerDealListResponse = z.infer<typeof ownerDealListResponseSchema>;

/**
 * GET /api/owner/deals/:id (SPEC 12a): read only. UPI IDs appear only masked, inside
 * `directPayments`; no PAN or bank detail is stored anywhere.
 */
export const ownerDealDetailResponseSchema = z.object({
  /** The deal type the request asked about (`ALL` when none); a deal of another kind is a 404. */
  kind: ownerKindSchema,
  deal: ownerDealRowSchema,
  contentLink: z.string().nullable(),
  contentUploads: z.array(z.object({ link: z.string(), uploadedAt: z.string() })),
  payments: z.array(adminPaymentSchema),
  directPayments: z.array(directPaymentViewSchema),
  disputes: z.array(disputeViewSchema),
  emails: z.array(adminEmailSchema),
  events: z.array(dealEventSchema),
  /** Products deals only, else null. Never the full address. */
  shippingAddress: dealShippingAddressSchema.nullable().optional(),
  /** Products deals: what is sent, in the order the brand typed it. Empty for every other kind. */
  products: z.array(z.object({ name: z.string(), quantity: z.number().int().positive() })),
  /**
   * Products deals: the printed retail price of the products. Information only: it is never money,
   * is in no total, and `informationOnly` says so. Null for every other kind.
   */
  productValueInformation: z
    .object({ retailPricePaise: paise, informationOnly: z.literal(true) })
    .nullable(),
  shipments: z.array(shipmentViewSchema),
  returns: z.array(returnViewSchema),
  /**
   * Barter deals: the terms the brand set and where shipping stands. Null for a normal deal; the
   * products fields are null on a location deal. `shippingOverdue` is derived, never stored.
   */
  barter: z
    .object({
      courierPartner: z.string().nullable(),
      shipWithinDays: z.number().int().nullable(),
      contentDueDays: z.number().int().nullable(),
      /** `YYYY-MM-DD`, set once the creator gives the address. */
      shipByDate: z.string().nullable(),
      shippingOverdue: z.boolean(),
    })
    .nullable(),
});

/** GET /api/owner/deals/:id?kind=: a deal whose kind is not the one given is a 404. */
export const ownerDealDetailQuerySchema = z.object(ownerKindShape).strict();

export type OwnerDealDetailQuery = z.infer<typeof ownerDealDetailQuerySchema>;

export type OwnerDealDetailResponse = z.infer<typeof ownerDealDetailResponseSchema>;

/** How many settlements the owner page shows (SPEC 12a). */
export const OWNER_SETTLEMENTS_SHOWN = 10;

/** One Razorpay settlement: a transfer from Razorpay to the bank account (SPEC 12a). */
export const ownerSettlementSchema = z.object({
  id: z.string(),
  amountPaise: paise,
  feesPaise: paise,
  taxPaise: paise,
  /** As Razorpay reports it: `created`, `processed` or `failed`. */
  status: z.string(),
  /** The bank reference (UTR), when Razorpay has one. */
  utr: z.string().nullable(),
  createdAt: z.string(),
});

export type OwnerSettlement = z.infer<typeof ownerSettlementSchema>;

/** GET /api/owner/settlements: the latest settlements, newest first, or null when not loaded. */
export const ownerSettlementsResponseSchema = z.object({
  settlements: z.array(ownerSettlementSchema).nullable(),
});

export type OwnerSettlementsResponse = z.infer<typeof ownerSettlementsResponseSchema>;
