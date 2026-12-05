import { eq, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { deals, ownerHiddenDeals } from '../db/schema/index.js';
import { findDeal, notFound, parseId } from '../deals/access.js';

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
