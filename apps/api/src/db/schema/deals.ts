import {
  CONTENT_DUE_DAYS_MAX,
  CONTENT_DUE_DAYS_MIN,
  COURIER_NAME_MAX,
  COURIER_NAME_MIN,
  MAX_PRODUCT_LINES,
  MIN_BARTER_MONEY_PAISE,
  MIN_PRODUCT_VALUE_PAISE,
  PRODUCT_NAME_MAX,
  PRODUCT_QUANTITY_MAX,
  PRODUCT_QUANTITY_MIN,
  SHIP_WITHIN_DAYS_MAX,
  SHIP_WITHIN_DAYS_MIN,
} from '@valueskins/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { users } from './users.js';
import {
  applicationStatusEnum,
  cancelledByRoleEnum,
  dealEventActorTypeEnum,
  dealKindEnum,
  dealStatusEnum,
  productDispositionEnum,
} from './enums.js';

/** A shared limit written into a CHECK as a literal: a bound parameter is not allowed there. */
const limit = (value: number) => sql.raw(String(value));

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const deals = pgTable(
  'deals',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    shortId: varchar('short_id', { length: 8 }).notNull().unique(),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    creatorId: uuid('creator_id').references(() => users.id, { onDelete: 'restrict' }),
    // Nullable while DRAFT (a half-filled form is saved as it is); the CHECK below
    // makes them required from OPEN onward.
    title: varchar('title', { length: 255 }),
    description: text('description'),
    budgetPaise: bigint('budget_paise', { mode: 'number' }),
    commissionBasePaise: bigint('commission_base_paise', { mode: 'number' }),
    commissionGstPaise: bigint('commission_gst_paise', { mode: 'number' }),
    commissionTotalPaise: bigint('commission_total_paise', { mode: 'number' }),
    creatorAmountPaise: bigint('creator_amount_paise', { mode: 'number' }),
    advancePaise: bigint('advance_paise', { mode: 'number' }),
    finalPaise: bigint('final_paise', { mode: 'number' }),
    applicationDeadline: date('application_deadline'),
    contentUploadDeadline: date('content_upload_deadline'),
    dealDeadline: date('deal_deadline'),
    status: dealStatusEnum('status').notNull().default('DRAFT'),
    // docs/BARTER_PLAN.md section 1: every deal made before barter deals existed is PAID.
    kind: dealKindEnum('kind').notNull().default('PAID'),
    // Barter terms (docs/BARTER_PLAN.md section 2). A barter deal's money for the creator is
    // creator_amount_paise, from the draft on; publish adds the fee and freezes the breakdown.
    productValuePaise: bigint('product_value_paise', { mode: 'number' }),
    productDisposition: productDispositionEnum('product_disposition'),
    courierPartner: varchar('courier_partner', { length: COURIER_NAME_MAX }),
    shipWithinDays: integer('ship_within_days'),
    contentDueDays: integer('content_due_days'),
    /** When the brand ticked "I have read the Guide for brands". A trigger requires it at publish. */
    guideAcceptedAt: timestamp('guide_accepted_at', { withTimezone: true, mode: 'date' }),
    // Products deals: the first address save sets the first, the creator's "received" the second.
    shipByDate: date('ship_by_date'),
    productReceivedAt: timestamp('product_received_at', { withTimezone: true, mode: 'date' }),
    contentLink: text('content_link'),
    contentUploadedAt: timestamp('content_uploaded_at', { withTimezone: true, mode: 'date' }),
    uploadCount: integer('upload_count').notNull().default(0),
    feedback: text('feedback'),
    revisionCount: integer('revision_count').notNull().default(0),
    publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true, mode: 'date' }),
    commissionPaidAt: timestamp('commission_paid_at', { withTimezone: true, mode: 'date' }),
    advancePaidAt: timestamp('advance_paid_at', { withTimezone: true, mode: 'date' }),
    approvedAt: timestamp('approved_at', { withTimezone: true, mode: 'date' }),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true, mode: 'date' }),
    cancelledById: uuid('cancelled_by_id').references(() => users.id, { onDelete: 'set null' }),
    cancelledByRole: cancelledByRoleEnum('cancelled_by_role'),
    cancellationReason: text('cancellation_reason'),
    ...timestamps,
  },
  (t) => [
    // Keyset pagination per owner and per status (SPEC 15): the filter column, then id descending.
    index('deals_brand_id_id_idx').on(t.brandId, t.id.desc()),
    index('deals_creator_id_id_idx').on(t.creatorId, t.id.desc()),
    index('deals_cancelled_by_id_idx').on(t.cancelledById),
    index('deals_status_id_idx').on(t.status, t.id.desc()),
    // The creators feed: open deals, newest published first (published_at, then id).
    index('deals_open_feed_idx')
      .on(t.publishedAt.desc(), t.id.desc())
      .where(sql`${t.status} = 'OPEN'`),
    // The admin search by short id prefix (LIKE 'AB1%') cannot use the unique index.
    index('deals_short_id_prefix_idx').on(t.shortId.op('varchar_pattern_ops')),
    index('deals_application_deadline_idx').on(t.applicationDeadline),
    index('deals_content_upload_deadline_idx').on(t.contentUploadDeadline),
    index('deals_deal_deadline_idx').on(t.dealDeadline),
    // The owner deal table (SPEC 12a) filters by the date the deal was created.
    index('deals_created_at_idx').on(t.createdAt),
    // The owner page (SPEC 12a) filters and groups every number by the date the fee was paid.
    index('deals_commission_paid_at_idx')
      .on(t.commissionPaidAt)
      .where(sql`${t.commissionPaidAt} is not null`),
    index('deals_kind_idx').on(t.kind),
    // From OPEN on. A paid deal needs everything it always has. A barter deal needs its own terms.
    check(
      'deals_published_fields_check',
      sql`${t.status} = 'DRAFT' or (
        ${t.title} is not null and ${t.description} is not null
        and ${t.applicationDeadline} is not null and ${t.budgetPaise} is not null
        and ${t.commissionBasePaise} is not null and ${t.commissionGstPaise} is not null
        and ${t.commissionTotalPaise} is not null and ${t.creatorAmountPaise} is not null
        and ${t.advancePaise} is not null and ${t.finalPaise} is not null
        and (
          (${t.kind} in ('PAID', 'BARTER_LOCATION')
            and ${t.contentUploadDeadline} is not null and ${t.dealDeadline} is not null)
          or (${t.kind} = 'BARTER_PRODUCTS'
            and ${t.productValuePaise} is not null and ${t.productDisposition} is not null
            and ${t.courierPartner} is not null and ${t.shipWithinDays} is not null
            and ${t.contentDueDays} is not null)
        )
      )`,
    ),
    check(
      'deals_product_value_check',
      sql`${t.productValuePaise} is null or (${t.productValuePaise} >= ${limit(MIN_PRODUCT_VALUE_PAISE)} and ${t.productValuePaise} % 100 = 0)`,
    ),
    // A draft may hold a name still being typed; from OPEN on it has the full length.
    check(
      'deals_courier_partner_check',
      sql`${t.courierPartner} is null or char_length(${t.courierPartner}) >= case when ${t.status} = 'DRAFT' then 1 else ${limit(COURIER_NAME_MIN)} end`,
    ),
    check(
      'deals_ship_within_days_check',
      sql`${t.shipWithinDays} is null or ${t.shipWithinDays} between ${limit(SHIP_WITHIN_DAYS_MIN)} and ${limit(SHIP_WITHIN_DAYS_MAX)}`,
    ),
    check(
      'deals_content_due_days_check',
      sql`${t.contentDueDays} is null or ${t.contentDueDays} between ${limit(CONTENT_DUE_DAYS_MIN)} and ${limit(CONTENT_DUE_DAYS_MAX)}`,
    ),
    // A barter deal has no advance, and its final is the creator's money (0 when there is none).
    check(
      'deals_barter_money_check',
      sql`${t.kind} = 'PAID' or ${t.status} = 'DRAFT' or (
        ${t.advancePaise} = 0 and ${t.finalPaise} = ${t.creatorAmountPaise} and ${t.creatorAmountPaise} >= 0
      )`,
    ),
    check(
      'deals_barter_draft_money_check',
      sql`${t.kind} = 'PAID' or ${t.status} <> 'DRAFT' or ${t.creatorAmountPaise} is null or ${t.creatorAmountPaise} >= ${limit(MIN_BARTER_MONEY_PAISE)}`,
    ),
  ],
);

/** The products a brand will send on a products deal, in the order typed (docs/BARTER_PLAN.md section 2). */
export const dealProducts = pgTable(
  'deal_products',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    name: varchar('name', { length: PRODUCT_NAME_MAX }).notNull(),
    quantity: integer('quantity').notNull(),
  },
  (t) => [
    // Also the index on the foreign key.
    unique('deal_products_deal_id_position_unique').on(t.dealId, t.position),
    check(
      'deal_products_position_check',
      sql`${t.position} between 0 and ${limit(MAX_PRODUCT_LINES - 1)}`,
    ),
    // Publishing asks for at least 2 characters; a draft may hold fewer.
    check('deal_products_name_check', sql`char_length(${t.name}) >= 1`),
    check(
      'deal_products_quantity_check',
      sql`${t.quantity} between ${limit(PRODUCT_QUANTITY_MIN)} and ${limit(PRODUCT_QUANTITY_MAX)}`,
    ),
  ],
);

export const contentUploads = pgTable(
  'content_uploads',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'cascade' }),
    link: text('link').notNull(),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (t) => [index('content_uploads_deal_id_idx').on(t.dealId)],
);

export const applications = pgTable(
  'applications',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'cascade' }),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: applicationStatusEnum('status').notNull().default('APPLIED'),
    ...timestamps,
  },
  (t) => [
    unique('applications_deal_id_creator_id_unique').on(t.dealId, t.creatorId),
    index('applications_creator_id_idx').on(t.creatorId),
    index('applications_status_idx').on(t.status),
  ],
);

export const dealEvents = pgTable(
  'deal_events',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'cascade' }),
    fromStatus: dealStatusEnum('from_status').notNull(),
    toStatus: dealStatusEnum('to_status').notNull(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    actorType: dealEventActorTypeEnum('actor_type').notNull(),
    note: text('note'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('deal_events_deal_id_idx').on(t.dealId),
    index('deal_events_actor_id_idx').on(t.actorId),
  ],
);
