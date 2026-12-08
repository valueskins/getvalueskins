import {
  RETURN_ALREADY_CONFIRMED,
  RETURN_ALREADY_DECIDED,
  RETURN_DEAL_CHANGED,
  RETURN_NOT_ALLOWED_NOW,
  RETURN_NOT_NEEDED,
  RETURN_WAITING_FOR_BRAND,
  barterOutstanding,
  mustReturnProducts,
  type ReturnView,
  type ShipmentNotReceivedInput,
  type ShipmentRecordInput,
} from '@valueskins/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { AuthenticatedUser } from '../auth/types.js';
import type { ApiContext } from '../context.js';
import { db } from '../db/client.js';
import { isUniqueViolation } from '../db/pgErrors.js';
import { dealReturns, deals } from '../db/schema/index.js';
import { loadConfirmedCreatorDeal, loadOwnedDeal, notFound, parseId } from '../deals/access.js';
import { recordReturnEvent } from '../deals/dealEvents.js';
import { needsPayout } from '../deals/payoutDetails.js';
import { runAfterCommit, transitionDeal, type Deal, type Tx } from '../deals/stateMachine.js';
import { dealReportTasks } from '../directPayments/directPaymentEmails.js';
import { finalConfirmed } from '../directPayments/view.js';
import { AppError } from '../errors/AppError.js';
import { emitDealChanged } from '../realtime/events.js';
import { returnConfirmedTask, returnNotReceivedTasks, returnRecordedTask } from './returnEmails.js';
import { returnConfirmed, toReturnView, type ReturnRow } from './returnView.js';

/**
 * The returns of a products deal marked "return" (docs/BARTER_PLAN.md section 7): a shipment the other
 * way round. The creator's record never moves the deal; the brand's confirmation completes it, and only
 * when the money is confirmed too. A decided return is never edited or deleted.
 */

/** The deal row under a share lock: it waits for a confirmation or a status change to finish. */
async function lockDeal(tx: Tx, dealId: string): Promise<Deal> {
  const [row] = await tx.select().from(deals).where(eq(deals.id, dealId)).for('share').limit(1);
  if (!row) throw notFound();
  return row;
}

const undecided = (returnId: string) =>
  and(eq(dealReturns.id, returnId), isNull(dealReturns.returnedAt), isNull(dealReturns.disputedAt));

const alreadyDecided = () => new AppError('RETURN_ALREADY_DECIDED', 409, RETURN_ALREADY_DECIDED);
const dealChanged = () => new AppError('RETURN_DEAL_CHANGED', 409, RETURN_DEAL_CHANGED);

/** POST /deals/:id/returns: the confirmed creator says the products are on their way back. */
export async function recordReturn(
  ctx: ApiContext,
  creator: AuthenticatedUser,
  rawDealId: unknown,
  input: ShipmentRecordInput,
): Promise<ReturnView> {
  const loaded = await loadConfirmedCreatorDeal(rawDealId, creator.id);
  let row: ReturnRow;
  try {
    row = await db.transaction(async (tx) => {
      const deal = await lockDeal(tx, loaded.id);
      if (!mustReturnProducts(deal)) {
        throw new AppError('RETURN_NOT_NEEDED', 409, RETURN_NOT_NEEDED);
      }
      if (deal.status !== 'APPROVED') {
        throw new AppError('RETURN_NOT_ALLOWED_NOW', 409, RETURN_NOT_ALLOWED_NOW);
      }
      if (await returnConfirmed(tx, deal.id)) {
        throw new AppError('RETURN_ALREADY_CONFIRMED', 409, RETURN_ALREADY_CONFIRMED);
      }
      const [inserted] = await tx
        .insert(dealReturns)
        .values({
          dealId: deal.id,
          courierName: input.courierName,
          trackingId: input.trackingId,
          recordedBy: creator.id,
          recordedAt: ctx.now(),
        })
        .returning();
      if (!inserted) throw new Error('return insert returned no row');
      await recordReturnEvent(tx, {
        dealId: deal.id,
        status: deal.status,
        kind: 'RETURN_RECORDED',
        returnId: inserted.id,
        actorId: creator.id,
      });
      return inserted;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('RETURN_ALREADY_RECORDED', 409, RETURN_WAITING_FOR_BRAND);
    }
    throw error;
  }

  emitDealChanged(loaded);
  await runAfterCommit(loaded, [returnRecordedTask(ctx.env, row)]);
  return toReturnView(row);
}

/** The return, its deal when the viewer is that deal's brand (else 404), and still open. */
async function loadOpenReturn(
  rawId: unknown,
  brand: AuthenticatedUser,
): Promise<{ row: ReturnRow; deal: Deal }> {
  const [row] = await db
    .select()
    .from(dealReturns)
    .where(eq(dealReturns.id, parseId(rawId)))
    .limit(1);
  if (!row) throw notFound();
  const deal = await loadOwnedDeal(row.dealId, brand.id);
  if (row.returnedAt || row.disputedAt) throw alreadyDecided();
  if (deal.status !== 'APPROVED') throw dealChanged();
  return { row, deal };
}

/**
 * POST /returns/:id/confirm: the brand has the products back. With the money confirmed too (or none),
 * this completes the deal in the same transaction; otherwise the deal stays APPROVED.
 */
export async function confirmReturn(
  ctx: ApiContext,
  brand: AuthenticatedUser,
  rawId: unknown,
): Promise<{ productReturn: ReturnView; deal: Deal }> {
  const { row, deal } = await loadOpenReturn(rawId, brand);
  const now = ctx.now();
  let confirmed: ReturnRow | undefined;

  const after = await transitionDeal({
    dealId: deal.id,
    from: 'APPROVED',
    to: 'COMPLETED',
    actor: { role: 'BRAND', id: brand.id },
    patch: { completedAt: now },
    metadata: { returnId: row.id },
    when: async (tx, current) => {
      const [updated] = await tx
        .update(dealReturns)
        .set({ returnedAt: now, confirmedBy: brand.id })
        .where(undecided(row.id))
        .returning();
      if (!updated) throw alreadyDecided();
      confirmed = updated;
      const owed = barterOutstanding({
        hasMoney: needsPayout(current),
        moneyConfirmed: await finalConfirmed(tx, current.id),
        mustReturn: true,
        returnConfirmed: true,
      });
      if (owed.length === 0) return true;
      await recordReturnEvent(tx, {
        dealId: current.id,
        status: current.status,
        kind: 'RETURN_CONFIRMED',
        returnId: row.id,
        actorId: brand.id,
      });
      return false;
    },
    afterCommit: [returnConfirmedTask(ctx.env, true), ...dealReportTasks(ctx.env, ctx.now)],
  });
  if (!confirmed) throw new Error('confirm finished without a confirmed return');

  if (after.status !== 'COMPLETED') {
    emitDealChanged(after);
    await runAfterCommit(after, [returnConfirmedTask(ctx.env, false)]);
  }
  return { productReturn: toReturnView(confirmed), deal: after };
}

/**
 * POST /returns/:id/not-received: the products did not come back, or came back damaged or wrong. The
 * deal does not move and the creator can record again. An alert, not a row in `disputes`.
 */
export async function markReturnNotReceived(
  ctx: ApiContext,
  brand: AuthenticatedUser,
  rawId: unknown,
  input: ShipmentNotReceivedInput,
): Promise<{ productReturn: ReturnView; deal: Deal }> {
  const { row } = await loadOpenReturn(rawId, brand);
  const { updated, deal } = await db.transaction(async (tx) => {
    const locked = await lockDeal(tx, row.dealId);
    if (locked.status !== 'APPROVED') throw dealChanged();
    const [changed] = await tx
      .update(dealReturns)
      .set({ disputedAt: ctx.now(), disputeReason: input.reason })
      .where(undecided(row.id))
      .returning();
    if (!changed) throw alreadyDecided();
    await recordReturnEvent(tx, {
      dealId: locked.id,
      status: locked.status,
      kind: 'RETURN_NOT_RECEIVED',
      returnId: changed.id,
      actorId: brand.id,
      note: input.reason,
    });
    return { updated: changed, deal: locked };
  });

  emitDealChanged(deal);
  await runAfterCommit(deal, returnNotReceivedTasks(ctx.env, updated, input.reason));
  return { productReturn: toReturnView(updated), deal };
}
