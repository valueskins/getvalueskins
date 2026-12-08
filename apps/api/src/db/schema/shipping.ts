import { COURIER_NAME_MAX } from '@valueskins/shared';
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { deals } from './deals.js';
import { users } from './users.js';

const time = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/**
 * The shipping address of a products deal (docs/BARTER_PLAN.md section 8). Everything that points
 * at a person or a door is encrypted; only the city and state are plain text. Deleting an address
 * nulls the encrypted columns and keeps the row.
 */
export const dealShippingAddresses = pgTable(
  'deal_shipping_addresses',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    // Unique, so it is also the index of the foreign key.
    dealId: uuid('deal_id')
      .notNull()
      .unique()
      .references(() => deals.id, { onDelete: 'cascade' }),
    recipientNameEncrypted: text('recipient_name_encrypted'),
    addressLine1Encrypted: text('address_line1_encrypted'),
    addressLine2Encrypted: text('address_line2_encrypted'),
    pinCodeEncrypted: text('pin_code_encrypted'),
    mobileEncrypted: text('mobile_encrypted'),
    city: varchar('city', { length: 60 }).notNull(),
    state: varchar('state', { length: 60 }).notNull(),
    consentAt: time('consent_at').notNull(),
    enteredAt: time('entered_at').notNull(),
    replacedAt: time('replaced_at'),
    deletedAt: time('deleted_at'),
  },
  (t) => [
    check(
      'deal_shipping_addresses_deleted_check',
      sql`${t.deletedAt} is null or (
        ${t.recipientNameEncrypted} is null and ${t.addressLine1Encrypted} is null
        and ${t.addressLine2Encrypted} is null and ${t.pinCodeEncrypted} is null
        and ${t.mobileEncrypted} is null
      )`,
    ),
    check(
      'deal_shipping_addresses_kept_check',
      sql`${t.deletedAt} is not null or (
        ${t.recipientNameEncrypted} is not null and ${t.addressLine1Encrypted} is not null
        and ${t.pinCodeEncrypted} is not null and ${t.mobileEncrypted} is not null
      )`,
    ),
  ],
);

/**
 * Each time the brand marks the products of a deal shipped (docs/BARTER_PLAN.md section 4). A row is
 * decided once, received or not received, and is never edited or deleted after that: another
 * attempt is a new row, as with a direct payment.
 */
export const dealShipments = pgTable(
  'deal_shipments',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'restrict' }),
    courierName: varchar('courier_name', { length: COURIER_NAME_MAX }).notNull(),
    trackingId: varchar('tracking_id', { length: 40 }).notNull(),
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    recordedAt: time('recorded_at').notNull().defaultNow(),
    receivedAt: time('received_at'),
    receivedBy: uuid('received_by').references(() => users.id, { onDelete: 'restrict' }),
    disputedAt: time('disputed_at'),
    disputeReason: text('dispute_reason'),
  },
  (t) => [
    index('deal_shipments_deal_id_idx').on(t.dealId),
    index('deal_shipments_recorded_by_idx').on(t.recordedBy),
    index('deal_shipments_received_by_idx').on(t.receivedBy),
    // One live shipment per deal: neither received nor marked not received.
    uniqueIndex('deal_shipments_one_live_per_deal_idx')
      .on(t.dealId)
      .where(sql`${t.receivedAt} is null and ${t.disputedAt} is null`),
    check(
      'deal_shipments_not_received_and_disputed_check',
      sql`${t.receivedAt} is null or ${t.disputedAt} is null`,
    ),
    check(
      'deal_shipments_received_by_check',
      sql`(${t.receivedBy} is null) = (${t.receivedAt} is null)`,
    ),
    check(
      'deal_shipments_dispute_reason_check',
      sql`(${t.disputeReason} is null) = (${t.disputedAt} is null)`,
    ),
  ],
);

/**
 * Each time the creator sent the products back on a "return" deal (docs/BARTER_PLAN.md section 7). The
 * same shape as a shipment, the other way round: the brand decides it once, returned or not received
 * back, and it is never edited or deleted after that.
 */
export const dealReturns = pgTable(
  'deal_returns',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'restrict' }),
    courierName: varchar('courier_name', { length: COURIER_NAME_MAX }).notNull(),
    trackingId: varchar('tracking_id', { length: 40 }).notNull(),
    /** The creator who sent them back. */
    recordedBy: uuid('recorded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    recordedAt: time('recorded_at').notNull().defaultNow(),
    returnedAt: time('returned_at'),
    /** The brand that confirmed they came back. */
    confirmedBy: uuid('confirmed_by').references(() => users.id, { onDelete: 'restrict' }),
    disputedAt: time('disputed_at'),
    disputeReason: text('dispute_reason'),
  },
  (t) => [
    index('deal_returns_deal_id_idx').on(t.dealId),
    index('deal_returns_recorded_by_idx').on(t.recordedBy),
    index('deal_returns_confirmed_by_idx').on(t.confirmedBy),
    // One live return per deal: neither confirmed nor marked not received.
    uniqueIndex('deal_returns_one_live_per_deal_idx')
      .on(t.dealId)
      .where(sql`${t.returnedAt} is null and ${t.disputedAt} is null`),
    check(
      'deal_returns_not_returned_and_disputed_check',
      sql`${t.returnedAt} is null or ${t.disputedAt} is null`,
    ),
    check(
      'deal_returns_confirmed_by_check',
      sql`(${t.confirmedBy} is null) = (${t.returnedAt} is null)`,
    ),
    check(
      'deal_returns_dispute_reason_check',
      sql`(${t.disputeReason} is null) = (${t.disputedAt} is null)`,
    ),
  ],
);
