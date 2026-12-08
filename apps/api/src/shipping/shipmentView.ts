import type { ShipmentStatus, ShipmentView } from '@valueskins/shared';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { dealShipments, deals } from '../db/schema/index.js';

export type ShipmentRow = typeof dealShipments.$inferSelect;

function statusOf(row: Pick<ShipmentRow, 'receivedAt' | 'disputedAt'>): ShipmentStatus {
  if (row.receivedAt) return 'RECEIVED';
  return row.disputedAt ? 'NOT_RECEIVED' : 'AWAITING_CONFIRMATION';
}

export function toShipmentView(row: ShipmentRow): ShipmentView {
  return {
    id: row.id,
    courierName: row.courierName,
    trackingId: row.trackingId,
    recordedAt: row.recordedAt.toISOString(),
    receivedAt: row.receivedAt?.toISOString() ?? null,
    disputedAt: row.disputedAt?.toISOString() ?? null,
    disputeReason: row.disputeReason,
    status: statusOf(row),
  };
}

/** Every shipment of a deal, oldest first. */
export async function listShipments(dealId: string): Promise<ShipmentView[]> {
  const rows = await db
    .select()
    .from(dealShipments)
    .where(eq(dealShipments.dealId, dealId))
    .orderBy(asc(dealShipments.recordedAt), asc(dealShipments.id));
  return rows.map(toShipmentView);
}

/**
 * Where a deal's shipments stand. A new one is recorded only after the one before it was refused, so a
 * waiting or received shipment is always the latest.
 */
export function latestShipmentStatus(
  shipments: readonly Pick<ShipmentView, 'status'>[],
): ShipmentStatus | null {
  const has = (status: ShipmentStatus) => shipments.some((s) => s.status === status);
  if (has('RECEIVED')) return 'RECEIVED';
  if (has('AWAITING_CONFIRMATION')) return 'AWAITING_CONFIRMATION';
  return shipments.length > 0 ? 'NOT_RECEIVED' : null;
}

/** The same for many deals in one query (GET /deals/mine). */
export async function latestShipmentStatuses(
  dealIds: string[],
): Promise<Map<string, ShipmentStatus>> {
  if (dealIds.length === 0) return new Map();
  const rows = await db
    .select({
      dealId: dealShipments.dealId,
      receivedAt: dealShipments.receivedAt,
      disputedAt: dealShipments.disputedAt,
    })
    .from(dealShipments)
    .where(inArray(dealShipments.dealId, dealIds));
  const byDeal = new Map<string, { status: ShipmentStatus }[]>();
  for (const row of rows) {
    byDeal.set(row.dealId, [...(byDeal.get(row.dealId) ?? []), { status: statusOf(row) }]);
  }
  return new Map(
    [...byDeal].map(([dealId, list]) => [dealId, latestShipmentStatus(list) as ShipmentStatus]),
  );
}

/** A subquery on the outer deal: a shipment that waits for the creator or was received. */
export function standingShipment() {
  return db
    .select({ one: sql`1` })
    .from(dealShipments)
    .where(and(eq(dealShipments.dealId, deals.id), isNull(dealShipments.disputedAt)));
}
