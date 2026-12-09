import { z } from 'zod';
import { DEAL_STATUSES } from '../dealStateMachine.js';
import { DIRECT_PAYMENT_STAGES, EMAIL_PROVIDERS } from '../enums.js';
import {
  ownerDealRangeShape,
  ownerKindSchema,
  ownerKindShape,
  withOwnerDateRange,
} from './owner.js';

/** Money in progress shows at most this many deals in a group; the group's count is the real one. */
export const OWNER_PROGRESS_DEALS_SHOWN = 50;
/** Each platform health list shows this many of the newest rows; the count above it is the real one. */
export const OWNER_HEALTH_ROWS_SHOWN = 10;

/**
 * The groups of money in progress, in the order the page shows them (SPEC 12a). A deal is in the
 * first of these it matches, checking DISPUTED first, so no deal is counted twice.
 */
export const OWNER_PROGRESS_GROUPS = [
  { key: 'ADVANCE_DUE', label: 'Advance due' },
  { key: 'ADVANCE_RECORDED', label: 'Advance recorded, not yet confirmed' },
  { key: 'ADVANCE_PAID', label: 'Advance paid, content not uploaded yet' },
  { key: 'CONTENT', label: 'Content stage' },
  { key: 'FINAL_DUE', label: 'Final due' },
  { key: 'FINAL_RECORDED', label: 'Final recorded, not yet confirmed' },
  { key: 'DISPUTED', label: 'Disputed' },
] as const;

export type OwnerProgressGroupKey = (typeof OWNER_PROGRESS_GROUPS)[number]['key'];

export const OWNER_PROGRESS_GROUP_KEYS = OWNER_PROGRESS_GROUPS.map((g) => g.key) as [
  OwnerProgressGroupKey,
  ...OwnerProgressGroupKey[],
];

const count = z.number().int().nonnegative();
const paise = z.number().int().nonnegative();

/**
 * GET /api/owner/in-progress takes only the deal type: it is always "right now", so the date range
 * does not apply (SPEC 12a).
 */
export const ownerInProgressQuerySchema = z.object(ownerKindShape).strict();

export type OwnerInProgressQuery = z.infer<typeof ownerInProgressQuerySchema>;

/** One deal in a money group. No UPI ID, masked or not, is ever part of it. */
export const ownerProgressDealSchema = z.object({
  id: z.string(),
  shortId: z.string(),
  title: z.string().nullable(),
  status: z.enum(DEAL_STATUSES),
  brandUsername: z.string(),
  creatorUsername: z.string().nullable(),
  /** What the brand still owes the creator on this deal, after the payments the creator confirmed. */
  owedPaise: paise,
  /** Whole days since the deal entered this stage, never negative. */
  daysInStage: count,
});

export type OwnerProgressDeal = z.infer<typeof ownerProgressDealSchema>;

export const ownerProgressGroupSchema = z.object({
  key: z.enum(OWNER_PROGRESS_GROUP_KEYS),
  count,
  owedPaise: paise,
  /** At most `OWNER_PROGRESS_DEALS_SHOWN`, the longest waiting first. */
  deals: z.array(ownerProgressDealSchema),
});

export type OwnerProgressGroup = z.infer<typeof ownerProgressGroupSchema>;

export const ownerInProgressResponseSchema = z.object({
  /** The deal type the groups were computed for. */
  kind: ownerKindSchema,
  groups: z.array(ownerProgressGroupSchema),
  totalCount: count,
  totalOwedPaise: paise,
});

export type OwnerInProgressResponse = z.infer<typeof ownerInProgressResponseSchema>;

/**
 * GET /api/owner/health?from=&to=&kind= (SPEC 12a). Open disputes and the four barter alerts are
 * always right now and ignore the range.
 */
export const ownerHealthQuerySchema = withOwnerDateRange(z.object(ownerDealRangeShape).strict());

export type OwnerHealthQuery = z.infer<typeof ownerHealthQuerySchema>;

const dealRef = {
  dealId: z.string(),
  shortId: z.string(),
};

export const ownerOpenDisputeRowSchema = z.object({
  ...dealRef,
  subject: z.string(),
  raisedAt: z.string(),
});

export const ownerFailedPaymentRowSchema = z.object({
  ...dealRef,
  amountPaise: paise,
  /** Razorpay's reason for a decline, or why a duplicate capture was refused. */
  reason: z.string().nullable(),
  failedAt: z.string(),
});

export const ownerNotReceivedRowSchema = z.object({
  ...dealRef,
  stage: z.enum(DIRECT_PAYMENT_STAGES),
  amountPaise: paise,
  reason: z.string().nullable(),
  markedAt: z.string(),
});

export const ownerFailedEmailRowSchema = z.object({
  id: z.string(),
  /** Null for an email that belongs to no deal, such as a sign-in code. */
  dealId: z.string().nullable(),
  shortId: z.string().nullable(),
  template: z.string(),
  provider: z.enum(EMAIL_PROVIDERS).nullable(),
  createdAt: z.string(),
});

export const OWNER_WEBHOOK_STATES = ['ERROR', 'NOT_PROCESSED'] as const;

/** A Razorpay event that failed or never finished. Neither its payload nor its error text is sent. */
export const ownerWebhookRowSchema = z.object({
  id: z.string(),
  eventType: z.string(),
  state: z.enum(OWNER_WEBHOOK_STATES),
  receivedAt: z.string(),
});

/**
 * One deal of a barter alert (SPEC 12a). `startedAt` is when it became a problem. No address, not
 * even the masked form, is ever part of it.
 */
export const ownerBarterAlertRowSchema = z.object({
  ...dealRef,
  title: z.string().nullable(),
  brandUsername: z.string(),
  creatorUsername: z.string().nullable(),
  startedAt: z.string(),
});

export const ownerBarterAlertSectionSchema = z.object({
  total: count,
  rows: z.array(ownerBarterAlertRowSchema),
});

export const ownerHealthResponseSchema = z.object({
  /** The deal type the rows that belong to a deal were computed for. */
  kind: ownerKindSchema,
  range: z.object({ from: z.string().nullable(), to: z.string().nullable() }),
  openDisputes: z.object({ total: count, rows: z.array(ownerOpenDisputeRowSchema) }),
  failedPayments: z.object({ total: count, rows: z.array(ownerFailedPaymentRowSchema) }),
  notReceived: z.object({ total: count, rows: z.array(ownerNotReceivedRowSchema) }),
  failedEmails: z.object({
    total: count,
    byProvider: z.array(z.object({ provider: z.enum(EMAIL_PROVIDERS).nullable(), count })),
    rows: z.array(ownerFailedEmailRowSchema),
  }),
  webhooks: z.object({
    withError: count,
    neverProcessed: count,
    rows: z.array(ownerWebhookRowSchema),
  }),
  /** Products deals past their ship-by date with nothing shipped (the shared `shippingOverdue` rule). */
  shippingOverdue: ownerBarterAlertSectionSchema,
  /** Products the creator refused, with no newer shipment from the brand. */
  productsNotReceived: ownerBarterAlertSectionSchema,
  /** Returns the brand refused, with no newer return from the creator. */
  returnsNotReceived: ownerBarterAlertSectionSchema,
  /** Products deals more than 24 hours past the fee with no shipping address entered. */
  addressMissing: ownerBarterAlertSectionSchema,
});

export type OwnerHealthResponse = z.infer<typeof ownerHealthResponseSchema>;
export type OwnerOpenDisputeRow = z.infer<typeof ownerOpenDisputeRowSchema>;
export type OwnerFailedPaymentRow = z.infer<typeof ownerFailedPaymentRowSchema>;
export type OwnerNotReceivedRow = z.infer<typeof ownerNotReceivedRowSchema>;
export type OwnerFailedEmailRow = z.infer<typeof ownerFailedEmailRowSchema>;
export type OwnerWebhookRow = z.infer<typeof ownerWebhookRowSchema>;
export type OwnerBarterAlertRow = z.infer<typeof ownerBarterAlertRowSchema>;
