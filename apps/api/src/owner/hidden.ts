import type { OwnerHiddenDeal, OwnerHiddenDealsResponse } from '@valueskins/shared';
import { and, desc, eq, lt, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { deals, ownerHiddenDeals, users } from '../db/schema/index.js';
import { decodeCursor, encodeCursor } from '../deals/cursor.js';
import { findDeal, notFound, parseId } from '../deals/access.js';
import { DELETED_USER_NAME } from '../deals/dealView.js';

/**
 * The one "not hidden" condition (SPEC 12a): every owner number, now and in later steps, adds it
 * to its `where`, so a deal the owner hid is left out everywhere on the owner page and nowhere else.
 */
export const notHiddenFromOwner: SQL = sql`not exists (select 1 from ${ownerHiddenDeals} where ${ownerHiddenDeals.dealId} = ${deals.id})`;

/** Hides a deal from the owner page. Hiding it again keeps the first time it was hidden. */
export async function hideDeal(rawId: unknown, now: Date): Promise<void> {
  const deal = await findDeal(parseId(rawId));
  if (!deal) throw notFound();
  await db
    .insert(ownerHiddenDeals)
    .values({ dealId: deal.id, hiddenAt: now })
    .onConflictDoNothing({ target: ownerHiddenDeals.dealId });
}

/** Shows a hidden deal on the owner page again. A deal that is not hidden stays as it is. */
export async function unhideDeal(rawId: unknown): Promise<void> {
  const deal = await findDeal(parseId(rawId));
  if (!deal) throw notFound();
  await db.delete(ownerHiddenDeals).where(eq(ownerHiddenDeals.dealId, deal.id));
}

const UNTITLED_DRAFT = 'Untitled draft';

/** The hidden deals, the most recently hidden first, a page at a time. */
export async function listHiddenDeals(
  cursor: string | undefined,
  limit: number,
): Promise<OwnerHiddenDealsResponse> {
  const after = cursor ? decodeCursor(cursor, { needsTime: true }) : null;
  const where = after
    ? or(
        lt(ownerHiddenDeals.hiddenAt, new Date(after.p!)),
        and(
          eq(ownerHiddenDeals.hiddenAt, new Date(after.p!)),
          lt(ownerHiddenDeals.dealId, after.i),
        ),
      )
    : undefined;

  const rows = await db
    .select({
      id: deals.id,
      shortId: deals.shortId,
      title: deals.title,
      brandUsername: users.username,
      brandDeletedAt: users.deletedAt,
      hiddenAt: ownerHiddenDeals.hiddenAt,
    })
    .from(ownerHiddenDeals)
    .innerJoin(deals, eq(deals.id, ownerHiddenDeals.dealId))
    .innerJoin(users, eq(users.id, deals.brandId))
    .where(where)
    .orderBy(desc(ownerHiddenDeals.hiddenAt), desc(ownerHiddenDeals.dealId))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const items: OwnerHiddenDeal[] = page.map((row) => ({
    id: row.id,
    shortId: row.shortId,
    title: row.title ?? UNTITLED_DRAFT,
    brandUsername: row.brandDeletedAt ? DELETED_USER_NAME : row.brandUsername,
    hiddenAt: row.hiddenAt.toISOString(),
  }));
  return {
    items,
    nextCursor:
      rows.length > limit && last
        ? encodeCursor({ p: last.hiddenAt.toISOString(), i: last.id })
        : null,
  };
}
