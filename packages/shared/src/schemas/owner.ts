import { z } from 'zod';
import { isOwnerCalendarDate } from '../ownerRange.js';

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

/**
 * GET /api/owner/summary?from=&to= (SPEC 12a). Both dates, both included, or neither for all time.
 * `from` may not be after `to`.
 */
export const ownerSummaryQuerySchema = z
  .object({
    from: ownerDate.optional(),
    to: ownerDate.optional(),
  })
  .strict()
  .refine((q) => (q.from === undefined) === (q.to === undefined), {
    message: 'Give both dates, or neither for all time',
    path: ['to'],
  })
  .refine((q) => q.from === undefined || q.to === undefined || q.from <= q.to, {
    message: 'The start date must be on or before the end date',
    path: ['to'],
  });

export type OwnerSummaryQuery = z.infer<typeof ownerSummaryQuerySchema>;

const paise = z.number().int().nonnegative();

/** One India Standard Time month of the owner summary (SPEC 12a). */
export const ownerSummaryMonthSchema = z.object({
  /** `YYYY-MM` in India Standard Time. */
  month: z.string().regex(/^\d{4}-\d{2}$/),
  paidDeals: z.number().int().nonnegative(),
  totalDealValuePaise: paise,
  creatorsEarnedPaise: paise,
  revenuePaise: paise,
  gstPaise: paise,
});

export type OwnerSummaryMonth = z.infer<typeof ownerSummaryMonthSchema>;

/** The money cards and the months of GET /api/owner/summary. Definitions in SPEC 12a. */
export const ownerSummaryResponseSchema = z.object({
  range: z.object({ from: z.string().nullable(), to: z.string().nullable() }),
  cards: z.object({
    paidDeals: z.number().int().nonnegative(),
    totalDealValuePaise: paise,
    creatorsEarnedPaise: paise,
    revenuePaise: paise,
    gstPaise: paise,
    brandsPaidPaise: paise,
    averageBudgetPaise: paise,
    averageFeePaise: paise,
    cancelledAfterFeeCount: z.number().int().nonnegative(),
  }),
  months: z.array(ownerSummaryMonthSchema),
});

export type OwnerSummaryResponse = z.infer<typeof ownerSummaryResponseSchema>;

/** One deal hidden from the owner page (SPEC 12a). */
export const ownerHiddenDealSchema = z.object({
  id: z.string(),
  shortId: z.string(),
  title: z.string(),
  brandUsername: z.string(),
  hiddenAt: z.string(),
});

export type OwnerHiddenDeal = z.infer<typeof ownerHiddenDealSchema>;

export const ownerHiddenDealsResponseSchema = z.object({
  items: z.array(ownerHiddenDealSchema),
  nextCursor: z.string().nullable(),
});

export type OwnerHiddenDealsResponse = z.infer<typeof ownerHiddenDealsResponseSchema>;
