import { and, eq, exists, inArray, isNotNull, lt, notExists, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { dealShippingAddresses, deals, disputes, users } from '../db/schema/index.js';
import { clearShippingAddresses } from './clear.js';

/**
 * Deletes every address the deletion rules should already have deleted: a completed deal, a cancelled
 * deal with no open dispute, or a creator whose account is deleted. Returns how many.
 */
export async function sweepShippingAddresses(at: Date): Promise<number> {
  const openDispute = db
    .select({ id: disputes.id })
    .from(disputes)
    .where(and(eq(disputes.dealId, deals.id), eq(disputes.status, 'OPEN')));
  const deletedCreator = db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, deals.creatorId), isNotNull(users.deletedAt)));
  const over = db
    .select({ id: deals.id })
    .from(deals)
    .where(
      or(
        eq(deals.status, 'COMPLETED'),
        and(eq(deals.status, 'CANCELLED'), notExists(openDispute)),
        exists(deletedCreator),
      ),
    );
  return clearShippingAddresses(db, inArray(dealShippingAddresses.dealId, over), at);
}

/** Products deals whose fee was paid before `cutoff` and that still have no address. */
export async function dealsWaitingForAddress(cutoff: Date) {
  const address = db
    .select({ id: dealShippingAddresses.id })
    .from(dealShippingAddresses)
    .where(eq(dealShippingAddresses.dealId, deals.id));
  return db
    .select({
      id: deals.id,
      shortId: deals.shortId,
      title: deals.title,
      creatorId: deals.creatorId,
    })
    .from(deals)
    .where(
      and(
        eq(deals.kind, 'BARTER_PRODUCTS'),
        eq(deals.status, 'COMMISSION_PAID'),
        lt(deals.commissionPaidAt, cutoff),
        notExists(address),
      ),
    );
}
