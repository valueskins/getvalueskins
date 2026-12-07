import { and, eq, inArray, isNull, type SQL } from 'drizzle-orm';
import type { db } from '../db/client.js';
import { dealShippingAddresses, deals, disputes } from '../db/schema/index.js';
import type { Tx } from '../deals/stateMachine.js';

/**
 * Deletes the encrypted parts of every address that matches (docs/BARTER_PLAN.md section 8). City and
 * state stay. This is the only place an address is deleted. Returns how many were.
 */
export async function clearShippingAddresses(
  executor: Tx | typeof db,
  which: SQL,
  at: Date,
): Promise<number> {
  const rows = await executor
    .update(dealShippingAddresses)
    .set({
      recipientNameEncrypted: null,
      addressLine1Encrypted: null,
      addressLine2Encrypted: null,
      pinCodeEncrypted: null,
      mobileEncrypted: null,
      deletedAt: at,
    })
    .where(and(which, isNull(dealShippingAddresses.deletedAt)))
    .returning({ id: dealShippingAddresses.id });
  return rows.length;
}

/**
 * Called in the transaction that ends a deal, or resolves a dispute on one, with the deal row locked:
 * a completed deal loses its address, and so does a cancelled deal with no open dispute.
 */
export async function clearAddressOfEndedDeal(
  tx: Tx,
  deal: { id: string; status: string },
  at: Date,
): Promise<void> {
  if (deal.status !== 'COMPLETED' && deal.status !== 'CANCELLED') return;
  if (deal.status === 'CANCELLED') {
    const [open] = await tx
      .select({ id: disputes.id })
      .from(disputes)
      .where(and(eq(disputes.dealId, deal.id), eq(disputes.status, 'OPEN')))
      .limit(1);
    if (open) return;
  }
  await clearShippingAddresses(tx, eq(dealShippingAddresses.dealId, deal.id), at);
}

/** Account deletion: every address the creator gave, on any deal. */
export async function clearAddressesOfCreator(tx: Tx, creatorId: string, at: Date): Promise<void> {
  const theirDeals = tx.select({ id: deals.id }).from(deals).where(eq(deals.creatorId, creatorId));
  await clearShippingAddresses(tx, inArray(dealShippingAddresses.dealId, theirDeals), at);
}
