import type { ReturnStatus, ReturnView } from '@valueskins/shared';
import { and, asc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { dealReturns, deals } from '../db/schema/index.js';
import type { Tx } from '../deals/stateMachine.js';

export type ReturnRow = typeof dealReturns.$inferSelect;

function statusOf(row: Pick<ReturnRow, 'returnedAt' | 'disputedAt'>): ReturnStatus {
  if (row.returnedAt) return 'RETURNED';
  return row.disputedAt ? 'NOT_RECEIVED' : 'AWAITING_CONFIRMATION';
}

export function toReturnView(row: ReturnRow): ReturnView {
  return {
    id: row.id,
    courierName: row.courierName,
    trackingId: row.trackingId,
    recordedAt: row.recordedAt.toISOString(),
    returnedAt: row.returnedAt?.toISOString() ?? null,
    disputedAt: row.disputedAt?.toISOString() ?? null,
    disputeReason: row.disputeReason,
    status: statusOf(row),
  };
}

/** Every return of a deal, oldest first. */
export async function listReturns(dealId: string): Promise<ReturnView[]> {
  const rows = await db
    .select()
    .from(dealReturns)
    .where(eq(dealReturns.dealId, dealId))
    .orderBy(asc(dealReturns.recordedAt), asc(dealReturns.id));
  return rows.map(toReturnView);
}

/**
 * Where a deal's returns stand. A new one is recorded only after the one before it was refused, so a
 * waiting or confirmed return is always the latest.
 */
export function latestReturnStatus(
  returns: readonly Pick<ReturnView, 'status'>[],
): ReturnStatus | null {
  const has = (status: ReturnStatus) => returns.some((r) => r.status === status);
  if (has('RETURNED')) return 'RETURNED';
  if (has('AWAITING_CONFIRMATION')) return 'AWAITING_CONFIRMATION';
  return returns.length > 0 ? 'NOT_RECEIVED' : null;
}

/** The same for many deals in one query (GET /deals/mine). */
export async function latestReturnStatuses(dealIds: string[]): Promise<Map<string, ReturnStatus>> {
  if (dealIds.length === 0) return new Map();
  const rows = await db
    .select({
      dealId: dealReturns.dealId,
      returnedAt: dealReturns.returnedAt,
      disputedAt: dealReturns.disputedAt,
    })
    .from(dealReturns)
    .where(inArray(dealReturns.dealId, dealIds));
  const byDeal = new Map<string, { status: ReturnStatus }[]>();
  for (const row of rows) {
    byDeal.set(row.dealId, [...(byDeal.get(row.dealId) ?? []), { status: statusOf(row) }]);
  }
  return new Map(
    [...byDeal].map(([dealId, list]) => [dealId, latestReturnStatus(list) as ReturnStatus]),
  );
}

/** Whether the brand confirmed the products came back. Read under the deal's row lock to decide. */
export async function returnConfirmed(tx: Tx, dealId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: dealReturns.id })
    .from(dealReturns)
    .where(and(eq(dealReturns.dealId, dealId), isNotNull(dealReturns.returnedAt)))
    .limit(1);
  return row !== undefined;
}

/** A subquery on the outer deal: a return that waits for the brand or was confirmed. */
export function standingReturn() {
  return db
    .select({ one: sql`1` })
    .from(dealReturns)
    .where(and(eq(dealReturns.dealId, deals.id), isNull(dealReturns.disputedAt)));
}
