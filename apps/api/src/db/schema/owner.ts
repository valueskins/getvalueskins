import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { deals } from './deals.js';

/**
 * Owner page login (SPEC 12a). Kept apart from `email_login_codes` and `sessions` on purpose: the
 * owner is not a `users` row, so a user session can never satisfy an owner check, and the reverse.
 * No address is stored: `email_hash` is an HMAC of the normalized `OWNER_EMAIL` keyed with
 * `SESSION_SECRET`, so a changed `OWNER_EMAIL` no longer matches old rows.
 */
export const ownerLoginCodes = pgTable(
  'owner_login_codes',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    emailHash: varchar('email_hash', { length: 64 }).notNull(),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    usedAt: timestamp('used_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('owner_login_codes_email_hash_created_at_idx').on(t.emailHash, t.createdAt),
    index('owner_login_codes_created_at_idx').on(t.createdAt),
    check('owner_login_codes_attempts_check', sql`${t.attempts} >= 0`),
  ],
);

/** A 12-hour owner session with no renewal (SPEC 12a). Only the SHA-256 of the token is stored. */
export const ownerSessions = pgTable(
  'owner_sessions',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    emailHash: varchar('email_hash', { length: 64 }).notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [index('owner_sessions_expires_at_idx').on(t.expiresAt)],
);

/**
 * Deals the owner hid from the owner page, such as test deals (SPEC 12a). A side table, not a column
 * on `deals`: a published deal is immutable, only the owner page reads this, and it changes nothing
 * else in the app. One row per hidden deal; showing it again deletes the row.
 */
export const ownerHiddenDeals = pgTable(
  'owner_hidden_deals',
  {
    dealId: uuid('deal_id')
      .primaryKey()
      .references(() => deals.id, { onDelete: 'cascade' }),
    hiddenAt: timestamp('hidden_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (t) => [index('owner_hidden_deals_hidden_at_idx').on(t.hiddenAt.desc(), t.dealId.desc())],
);
