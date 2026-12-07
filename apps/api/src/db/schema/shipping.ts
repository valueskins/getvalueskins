import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { deals } from './deals.js';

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
