import { z } from 'zod';
import { ownerKindSchema, ownerKindShape } from './owner.js';
import { OWNER_PROGRESS_GROUP_KEYS } from './ownerProgress.js';

/** Failed fee payments and failed emails count from this many days before now (SPEC 12a). */
export const OWNER_ATTENTION_DAYS = 7;

/** An item lists at most this many deal ids; its count is always the true total. */
export const OWNER_ATTENTION_DEAL_IDS = 50;

/** GET /api/owner/attention takes only the deal type: it is always "right now" (SPEC 12a). */
export const ownerAttentionQuerySchema = z.object(ownerKindShape).strict();

export type OwnerAttentionQuery = z.infer<typeof ownerAttentionQuerySchema>;

export const OWNER_ATTENTION_TYPES = [
  'OWED_TO_CREATORS',
  'OPEN_DISPUTES',
  'FAILED_FEE_PAYMENTS',
  'NOT_RECEIVED',
  'FAILED_EMAILS',
  'WEBHOOK_PROBLEMS',
  'SHIPPING_OVERDUE',
  'PRODUCTS_NOT_RECEIVED',
  'RETURNS_NOT_RECEIVED',
  'ADDRESS_MISSING',
] as const;

export type OwnerAttentionType = (typeof OWNER_ATTENTION_TYPES)[number];

/** One thing that needs the owner. Only items that exist are listed (SPEC 12a). */
export const ownerAttentionItemSchema = z.object({
  type: z.enum(OWNER_ATTENTION_TYPES),
  /** The stage, for money owed to creators only. */
  group: z.enum(OWNER_PROGRESS_GROUP_KEYS).nullable(),
  count: z.number().int().positive(),
  /** The amount, where one applies: what is owed, or the failed payments' total. Else null. */
  amountPaise: z.number().int().nonnegative().nullable(),
  /** The deals it covers, at most `OWNER_ATTENTION_DEAL_IDS`; none for webhook events. */
  dealIds: z.array(z.string()),
});

export type OwnerAttentionItem = z.infer<typeof ownerAttentionItemSchema>;

export const ownerAttentionResponseSchema = z.object({
  /** The deal type the items that belong to a deal were computed for. */
  kind: ownerKindSchema,
  items: z.array(ownerAttentionItemSchema),
});

export type OwnerAttentionResponse = z.infer<typeof ownerAttentionResponseSchema>;
