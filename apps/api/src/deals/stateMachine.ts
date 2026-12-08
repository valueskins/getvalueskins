import {
  DEAL_JUST_CHANGED,
  DEAL_KINDS,
  canTransition,
  type ActorRole,
  type DealStatus,
} from '@valueskins/shared';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { dealEvents, deals } from '../db/schema/index.js';
import { AppError } from '../errors/AppError.js';
import { logger } from '../logging/logger.js';
import { captureError } from '../observability/sentry.js';
import { emitDealTransition } from '../realtime/events.js';
import { clearAddressOfEndedDeal } from '../shipping/clear.js';

export type Deal = typeof deals.$inferSelect;
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Columns a transition may set along with the status. Identity and the status itself are not patchable. */
export type DealPatch = Partial<
  Omit<
    typeof deals.$inferInsert,
    'id' | 'shortId' | 'brandId' | 'status' | 'createdAt' | 'updatedAt'
  >
>;

export interface DealActor {
  role: ActorRole;
  /** The user id, absent for SYSTEM. */
  id?: string | null;
}

/** Runs after the transaction has committed: sockets and emails (SPEC 5.3). */
export type AfterCommitTask = (deal: Deal) => Promise<void>;

export interface TransitionDealInput {
  dealId: string;
  from: DealStatus;
  to: DealStatus;
  actor: DealActor;
  patch?: DealPatch;
  note?: string;
  metadata?: Record<string, unknown>;
  /**
   * Runs inside the transaction with the row locked, before anything moves. It saves what the caller
   * came to save and answers whether the deal moves now. False commits what it wrote and leaves the
   * status alone: no event, no socket events and none of the `afterCommit` tasks. A barter deal that
   * waits for two things uses it, so the two confirmations decide one after the other (SPEC 5.3).
   */
  when?: (tx: Tx, current: Deal) => Promise<boolean>;
  /** Runs inside the transaction on the row locked with FOR UPDATE; returns more columns to set (publish computes the breakdown here). */
  prepare?: (tx: Tx, current: Deal) => Promise<DealPatch>;
  /** Runs inside the same transaction after the status changed; a throw rolls the whole transition back (confirm uses it). */
  within?: (tx: Tx, updated: Deal) => Promise<void>;
  afterCommit?: AfterCommitTask[];
}

/** The deal is not where the caller thought it was. The message never names a status (SPEC 16). */
function invalidTransition(): AppError {
  return new AppError('INVALID_TRANSITION', 409, DEAL_JUST_CHANGED);
}

function actorType(role: ActorRole): 'USER' | 'SYSTEM' | 'ADMIN' {
  if (role === 'SYSTEM') return 'SYSTEM';
  if (role === 'ADMIN') return 'ADMIN';
  return 'USER';
}

/**
 * The ship-by date of a products deal, set once when the creator first gives the address. It writes
 * this one column and never the status.
 */
export async function setShipByDate(tx: Tx, dealId: string, shipByDate: string): Promise<void> {
  await tx.update(deals).set({ shipByDate }).where(eq(deals.id, dealId));
}

/**
 * The only way a deal's status changes (SPEC 5.3, CLAUDE.md rule 2). In one
 * transaction: lock the row, check the move is allowed for the deal's kind,
 * UPDATE ... WHERE id AND status = :from (zero rows means someone else changed
 * it first: 409), then the deal_events row. Side effects run only
 * after commit and never fail the request.
 */
export async function transitionDeal(input: TransitionDealInput): Promise<Deal> {
  const { dealId, from, to, actor } = input;

  // A move no kind of deal allows is refused before the database is touched.
  if (!DEAL_KINDS.some((kind) => canTransition(from, to, actor.role, kind))) {
    throw invalidTransition();
  }

  const { deal: updated, moved } = await db.transaction(async (tx) => {
    // Without `prepare` the lock is the one the UPDATE below takes anyway.
    const [current] = await tx
      .select()
      .from(deals)
      .where(and(eq(deals.id, dealId), eq(deals.status, from)))
      .for(input.prepare ? 'update' : 'no key update')
      .limit(1);
    if (!current || !canTransition(from, to, actor.role, current.kind)) throw invalidTransition();
    if (input.when && !(await input.when(tx, current))) return { deal: current, moved: false };
    const prepared: DealPatch = input.prepare ? await input.prepare(tx, current) : {};

    const [row] = await tx
      .update(deals)
      .set({ ...prepared, ...input.patch, status: to })
      .where(and(eq(deals.id, dealId), eq(deals.status, from)))
      .returning();
    if (!row) throw invalidTransition();

    await tx.insert(dealEvents).values({
      dealId,
      fromStatus: from,
      toStatus: to,
      actorId: actor.id ?? null,
      actorType: actorType(actor.role),
      note: input.note ?? null,
      metadata: input.metadata ?? null,
    });

    // A deal that ends loses its shipping address in the same transaction (SPEC 7.2a).
    await clearAddressOfEndedDeal(tx, row, row.completedAt ?? row.cancelledAt ?? new Date());

    if (input.within) await input.within(tx, row);
    return { deal: row, moved: true };
  });
  if (!moved) return updated;

  // Realtime (SPEC 10): once per committed transition, before the slower email tasks. It never throws.
  await emitDealTransition({ from, to, deal: updated });

  await runAfterCommit(updated, input.afterCommit ?? []);
  return updated;
}

/** Side effects of a committed change, one after another. A failure never fails the request. */
export async function runAfterCommit(deal: Deal, tasks: AfterCommitTask[]): Promise<void> {
  for (const task of tasks) {
    try {
      await task(deal);
    } catch (error) {
      // The change is committed and stays so. Only the message is logged:
      // a task error can carry addresses or provider detail.
      logger.error(
        { dealId: deal.id, error: error instanceof Error ? error.message : 'unknown' },
        'deal afterCommit task failed',
      );
      captureError(error, 'deal afterCommit task');
    }
  }
}
