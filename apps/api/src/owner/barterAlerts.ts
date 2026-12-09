import { endOfDayIST, shippingOverdue, type OwnerKindFilter } from '@valueskins/shared';
import { and, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import { alias, type PgColumn } from 'drizzle-orm/pg-core';
import { db } from '../db/client.js';
import { dealReturns, dealShipments, deals, users } from '../db/schema/index.js';
import { DELETED_USER_NAME } from '../deals/dealView.js';
import { latestShipmentStatuses } from '../shipping/shipmentView.js';
import {
  ADDRESS_WAIT_MS,
  addressWaitCutoff,
  waitingForAddressCondition,
} from '../shipping/jobs.js';
import { notHiddenFromOwner } from './hidden.js';
import { kindCondition } from './kind.js';

const brand = alias(users, 'alert_brand');
const creator = alias(users, 'alert_creator');

/** The four barter alerts (SPEC 12a). */
export const BARTER_ALERT_TYPES = [
  'SHIPPING_OVERDUE',
  'PRODUCTS_NOT_RECEIVED',
  'RETURNS_NOT_RECEIVED',
  'ADDRESS_MISSING',
] as const;

export type BarterAlertType = (typeof BARTER_ALERT_TYPES)[number];

/** One deal in an alert. Never any part of an address. */
export interface BarterAlertDeal {
  id: string;
  shortId: string;
  title: string | null;
  brandUsername: string;
  creatorUsername: string | null;
  /** When it became a problem. */
  startedAt: Date;
}

/** Deals that ended have nothing left for the owner to chase. */
const ENDED = ['CANCELLED', 'COMPLETED'] as const;

const dealColumns = {
  id: deals.id,
  shortId: deals.shortId,
  title: deals.title,
  brandUsername: brand.username,
  brandDeletedAt: brand.deletedAt,
  creatorUsername: creator.username,
  creatorDeletedAt: creator.deletedAt,
};

type DealColumns = {
  id: string;
  shortId: string;
  title: string | null;
  brandUsername: string;
  brandDeletedAt: Date | null;
  creatorUsername: string | null;
  creatorDeletedAt: Date | null;
};

function toDeal(r: DealColumns, startedAt: Date): BarterAlertDeal {
  return {
    id: r.id,
    shortId: r.shortId,
    title: r.title,
    brandUsername: r.brandDeletedAt ? DELETED_USER_NAME : r.brandUsername,
    creatorUsername: r.creatorUsername
      ? r.creatorDeletedAt
        ? DELETED_USER_NAME
        : r.creatorUsername
      : null,
    startedAt,
  };
}

/** The products deals the owner can see, of the deal type filter's kind. */
function productsDeals(kind: OwnerKindFilter): SQL[] {
  const ofKind = kindCondition(kind);
  return [eq(deals.kind, 'BARTER_PRODUCTS'), notHiddenFromOwner, ...(ofKind ? [ofKind] : [])];
}

/** Longest waiting first; the id breaks a tie so the order is always the same. */
function oldestFirst(list: BarterAlertDeal[]): BarterAlertDeal[] {
  return list.sort(
    (a, b) => a.startedAt.getTime() - b.startedAt.getTime() || (a.id < b.id ? -1 : 1),
  );
}

/** The columns of a deal in an alert, joined to its brand and its creator, if it has one. */
function dealsWith<T extends Record<string, PgColumn>>(extra: T) {
  return db
    .select({ ...dealColumns, ...extra })
    .from(deals)
    .innerJoin(brand, eq(brand.id, deals.brandId))
    .leftJoin(creator, eq(creator.id, deals.creatorId));
}

/**
 * The four barter alerts, right now (SPEC 12a), each as the deals it covers, longest waiting first.
 * Hidden deals are left out. Nothing here reads an address column.
 */
export async function loadBarterAlerts(
  now: Date,
  kind: OwnerKindFilter = 'ALL',
): Promise<Record<BarterAlertType, BarterAlertDeal[]>> {
  const base = productsDeals(kind);
  const addressCutoff = addressWaitCutoff(now);

  // Refused and not replaced: the deal's latest shipment (or return) is the one that was refused.
  const newerShipment = sql`exists (select 1 from deal_shipments n where n.deal_id = ${dealShipments.dealId} and (n.recorded_at, n.id) > (${dealShipments.recordedAt}, ${dealShipments.id}))`;
  const newerReturn = sql`exists (select 1 from deal_returns n where n.deal_id = ${dealReturns.dealId} and (n.recorded_at, n.id) > (${dealReturns.recordedAt}, ${dealReturns.id}))`;
  const notEnded = sql`${deals.status} not in (${sql.join(
    ENDED.map((s) => sql`${s}`),
    sql`, `,
  )})`;

  const [candidates, shipmentRows, returnRows, addressRows] = await Promise.all([
    // Shipping overdue: the shared rule decides. The query only narrows to the deals it applies to.
    dealsWith({ status: deals.status, shipByDate: deals.shipByDate }).where(
      and(...base, eq(deals.status, 'COMMISSION_PAID'), isNotNull(deals.shipByDate)),
    ),
    db
      .select({ ...dealColumns, startedAt: dealShipments.disputedAt })
      .from(dealShipments)
      .innerJoin(deals, eq(deals.id, dealShipments.dealId))
      .innerJoin(brand, eq(brand.id, deals.brandId))
      .leftJoin(creator, eq(creator.id, deals.creatorId))
      .where(
        and(...base, notEnded, isNotNull(dealShipments.disputedAt), sql`not ${newerShipment}`),
      ),
    db
      .select({ ...dealColumns, startedAt: dealReturns.disputedAt })
      .from(dealReturns)
      .innerJoin(deals, eq(deals.id, dealReturns.dealId))
      .innerJoin(brand, eq(brand.id, deals.brandId))
      .leftJoin(creator, eq(creator.id, deals.creatorId))
      .where(and(...base, notEnded, isNotNull(dealReturns.disputedAt), sql`not ${newerReturn}`)),
    dealsWith({ commissionPaidAt: deals.commissionPaidAt }).where(
      and(...base, waitingForAddressCondition(addressCutoff)),
    ),
  ]);

  const latest = await latestShipmentStatuses(candidates.map((c) => c.id));
  const overdue = candidates.flatMap((c) =>
    c.shipByDate &&
    shippingOverdue(
      {
        status: c.status,
        kind: 'BARTER_PRODUCTS',
        shipByDate: c.shipByDate,
        latestShipment: latest.get(c.id) ?? null,
      },
      now,
    )
      ? [toDeal(c, endOfDayIST(c.shipByDate))]
      : [],
  );

  return {
    SHIPPING_OVERDUE: oldestFirst(overdue),
    PRODUCTS_NOT_RECEIVED: oldestFirst(shipmentRows.map((r) => toDeal(r, r.startedAt!))),
    RETURNS_NOT_RECEIVED: oldestFirst(returnRows.map((r) => toDeal(r, r.startedAt!))),
    ADDRESS_MISSING: oldestFirst(
      addressRows.map((r) => toDeal(r, new Date(r.commissionPaidAt!.getTime() + ADDRESS_WAIT_MS))),
    ),
  };
}
