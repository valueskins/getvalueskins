import {
  NO_ADDRESS_TO_SHIP_TO,
  SHIPMENT_ALREADY_DECIDED,
  SHIPMENT_DEAL_CHANGED,
  SHIPMENT_NOT_ALLOWED_NOW,
  SHIPMENT_NOT_NEEDED,
  SHIPMENT_WAITING_FOR_CREATOR,
  addCalendarDays,
  todayIST,
  type ShipmentNotReceivedInput,
  type ShipmentRecordInput,
  type ShipmentView,
} from '@valueskins/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { AuthenticatedUser } from '../auth/types.js';
import type { ApiContext } from '../context.js';
import { db } from '../db/client.js';
import { dealShipments, deals } from '../db/schema/index.js';
import { loadConfirmedCreatorDeal, loadOwnedDeal, notFound, parseId } from '../deals/access.js';
import { recordShipmentEvent } from '../deals/dealEvents.js';
import { transitionDeal, type Deal, type Tx } from '../deals/stateMachine.js';
import { AppError } from '../errors/AppError.js';
import { isUniqueViolation } from '../db/pgErrors.js';
import { emitDealChanged } from '../realtime/events.js';
import { notReceivedTasks, receivedEmailTask, shippedEmailTask } from './shipmentEmails.js';
import { toShipmentView, type ShipmentRow } from './shipmentView.js';
import { hasSavedAddress } from './view.js';

/**
 * The shipments of a products deal (docs/BARTER_PLAN.md section 4). Like a direct payment, the brand's
 * record never moves the deal: only the confirmed creator's "received" does. A decided shipment is
 * never edited or deleted; a new one is recorded instead.
 */

/** Whether anything was ever recorded as shipped, which fixes the address (SPEC 7.2a). */
export async function hasShipment(tx: Tx, dealId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: dealShipments.id })
    .from(dealShipments)
    .where(eq(dealShipments.dealId, dealId))
    .limit(1);
  return row !== undefined;
}

/** The deal row under a share lock: it waits for an address save or a status change to finish. */
async function lockDeal(tx: Tx, dealId: string): Promise<Deal> {
  const [row] = await tx.select().from(deals).where(eq(deals.id, dealId)).for('share').limit(1);
  if (!row) throw notFound();
  return row;
}

const undecided = (shipmentId: string) =>
  and(
    eq(dealShipments.id, shipmentId),
    isNull(dealShipments.receivedAt),
    isNull(dealShipments.disputedAt),
  );

const alreadyDecided = () =>
  new AppError('SHIPMENT_ALREADY_DECIDED', 409, SHIPMENT_ALREADY_DECIDED);

/** POST /deals/:id/shipments: the deal's brand says the products are on the way. */
export async function recordShipment(
  ctx: ApiContext,
  brand: AuthenticatedUser,
  rawDealId: unknown,
  input: ShipmentRecordInput,
): Promise<ShipmentView> {
  const loaded = await loadOwnedDeal(rawDealId, brand.id);
  let row: ShipmentRow;
  try {
    row = await db.transaction(async (tx) => {
      const deal = await lockDeal(tx, loaded.id);
      if (deal.kind !== 'BARTER_PRODUCTS') {
        throw new AppError('SHIPMENT_NOT_NEEDED', 409, SHIPMENT_NOT_NEEDED);
      }
      if (deal.status !== 'COMMISSION_PAID') {
        throw new AppError('SHIPMENT_NOT_ALLOWED_NOW', 409, SHIPMENT_NOT_ALLOWED_NOW);
      }
      if (!(await hasSavedAddress(tx, deal.id))) {
        throw new AppError('NO_SHIPPING_ADDRESS', 409, NO_ADDRESS_TO_SHIP_TO);
      }
      const [inserted] = await tx
        .insert(dealShipments)
        .values({
          dealId: deal.id,
          courierName: input.courierName,
          trackingId: input.trackingId,
          recordedBy: brand.id,
          recordedAt: ctx.now(),
        })
        .returning();
      if (!inserted) throw new Error('shipment insert returned no row');
      await recordShipmentEvent(tx, {
        dealId: deal.id,
        status: deal.status,
        kind: 'SHIPMENT_RECORDED',
        shipmentId: inserted.id,
        actorId: brand.id,
      });
      return inserted;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('SHIPMENT_ALREADY_RECORDED', 409, SHIPMENT_WAITING_FOR_CREATOR);
    }
    throw error;
  }

  // After the commit, and never failing the request. The status did not change: refetch (SPEC 10).
  emitDealChanged(loaded);
  try {
    await shippedEmailTask(ctx.env, row)(loaded);
  } catch {
    // The record is saved; send() already logs its own failures.
  }
  return toShipmentView(row);
}

/** The shipment, its deal when the viewer is that deal's confirmed creator (else 404), and still open. */
async function loadOpenShipment(
  rawId: unknown,
  creator: AuthenticatedUser,
): Promise<{ row: ShipmentRow; deal: Deal }> {
  const [row] = await db
    .select()
    .from(dealShipments)
    .where(eq(dealShipments.id, parseId(rawId)))
    .limit(1);
  if (!row) throw notFound();
  const deal = await loadConfirmedCreatorDeal(row.dealId, creator.id);
  if (row.receivedAt || row.disputedAt) throw alreadyDecided();
  if (deal.status !== 'COMMISSION_PAID') {
    throw new AppError('SHIPMENT_DEAL_CHANGED', 409, SHIPMENT_DEAL_CHANGED);
  }
  return { row, deal };
}

/**
 * POST /shipments/:id/received: one transition to PRODUCT_RECEIVED, with the shipment marked in the
 * same transaction. The content deadline starts from today in India. Two at once: one wins.
 */
export async function confirmShipmentReceived(
  ctx: ApiContext,
  creator: AuthenticatedUser,
  rawId: unknown,
): Promise<{ shipment: ShipmentView; deal: Deal }> {
  const { row, deal } = await loadOpenShipment(rawId, creator);
  if (deal.contentDueDays === null) throw new Error(`products deal ${deal.id} has no content days`);
  const now = ctx.now();
  const contentDueBy = addCalendarDays(todayIST(now), deal.contentDueDays);
  let received: ShipmentRow | undefined;

  const moved = await transitionDeal({
    dealId: deal.id,
    from: 'COMMISSION_PAID',
    to: 'PRODUCT_RECEIVED',
    actor: { role: 'CREATOR', id: creator.id },
    patch: { productReceivedAt: now, contentUploadDeadline: contentDueBy },
    metadata: { shipmentId: row.id },
    within: async (tx) => {
      const [updated] = await tx
        .update(dealShipments)
        .set({ receivedAt: now, receivedBy: creator.id })
        .where(undecided(row.id))
        .returning();
      if (!updated) throw alreadyDecided();
      received = updated;
    },
    afterCommit: [receivedEmailTask(ctx.env, contentDueBy)],
  });
  if (!received) throw new Error('receive finished without a received shipment');
  return { shipment: toShipmentView(received), deal: moved };
}

/**
 * POST /shipments/:id/not-received: nothing arrived, or it arrived damaged or wrong. The deal does not
 * move and the brand can record a new shipment. An alert, not a row in `disputes`.
 */
export async function markShipmentNotReceived(
  ctx: ApiContext,
  creator: AuthenticatedUser,
  rawId: unknown,
  input: ShipmentNotReceivedInput,
): Promise<{ shipment: ShipmentView; deal: Deal }> {
  const { row } = await loadOpenShipment(rawId, creator);
  const { updated, deal } = await db.transaction(async (tx) => {
    const locked = await lockDeal(tx, row.dealId);
    if (locked.status !== 'COMMISSION_PAID') {
      throw new AppError('SHIPMENT_DEAL_CHANGED', 409, SHIPMENT_DEAL_CHANGED);
    }
    const [changed] = await tx
      .update(dealShipments)
      .set({ disputedAt: ctx.now(), disputeReason: input.reason })
      .where(undecided(row.id))
      .returning();
    if (!changed) throw alreadyDecided();
    await recordShipmentEvent(tx, {
      dealId: locked.id,
      status: locked.status,
      kind: 'SHIPMENT_NOT_RECEIVED',
      shipmentId: changed.id,
      actorId: creator.id,
      note: input.reason,
    });
    return { updated: changed, deal: locked };
  });

  emitDealChanged(deal);
  for (const task of notReceivedTasks(ctx.env, updated, input.reason)) {
    try {
      await task(deal);
    } catch {
      // The record is saved; a failed email never fails the request.
    }
  }
  return { shipment: toShipmentView(updated), deal };
}
