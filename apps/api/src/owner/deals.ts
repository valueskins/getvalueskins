import {
  OWNER_DEALS_PAGE,
  netAfterFeesPaise,
  ownerKindOf,
  shippingOverdue,
  type OwnerDealDetailResponse,
  type OwnerDealListQuery,
  type OwnerDealListResponse,
  type OwnerDealRow,
  type OwnerKindFilter,
  type ReturnStatus,
  type ShipmentStatus,
} from '@valueskins/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  like,
  lt,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { escapeLike, loadDealActivity } from '../admin/dealActivity.js';
import { db } from '../db/client.js';
import {
  brandBilling,
  contentUploads,
  deals,
  invoices,
  ownerHiddenDeals,
  payments,
  users,
} from '../db/schema/index.js';
import { findDeal, notFound, parseId } from '../deals/access.js';
import { decodeCursor, encodeCursor } from '../deals/cursor.js';
import { DELETED_USER_NAME, iso } from '../deals/dealView.js';
import { loadDealProducts } from '../deals/products.js';
import { listReturns, latestReturnStatuses } from '../shipping/returnView.js';
import {
  latestShipmentStatus,
  listShipments,
  latestShipmentStatuses,
} from '../shipping/shipmentView.js';
import { notHiddenFromOwner } from './hidden.js';
import { kindCondition } from './kind.js';
import { ownerRangeInstants } from './range.js';
import { isValidFee, UNAVAILABLE, type Maybe, type OwnerRazorpay } from './razorpayData.js';
import type { ShippingKeyEnv } from '../shipping/encryption.js';
import { shippingSummary } from '../shipping/view.js';

const brand = alias(users, 'owner_brand');
const creator = alias(users, 'owner_creator');

/** Every column of a row (SPEC 12a): the deal's own columns, its brand, billing and creator. */
const rowColumns = {
  deal: deals,
  brandUsername: brand.username,
  brandName: brand.name,
  brandDeletedAt: brand.deletedAt,
  billingName: brandBilling.billingName,
  gstin: brandBilling.gstin,
  creatorUsername: creator.username,
  creatorName: creator.name,
  creatorDeletedAt: creator.deletedAt,
  hiddenAt: ownerHiddenDeals.hiddenAt,
  feePaymentRowId: payments.id,
  feeRazorpayPaymentId: payments.razorpayPaymentId,
  savedFeePaise: payments.razorpayFeePaise,
  applicationCount: sql<number>`(select count(*) from applications where applications.deal_id = ${deals.id})::int`,
  productLineCount: sql<number>`(select count(*) from deal_products where deal_products.deal_id = ${deals.id})::int`,
};

type RowData = {
  deal: typeof deals.$inferSelect;
  brandUsername: string;
  brandName: string;
  brandDeletedAt: Date | null;
  billingName: string | null;
  gstin: string | null;
  creatorUsername: string | null;
  creatorName: string | null;
  creatorDeletedAt: Date | null;
  hiddenAt: Date | null;
  feePaymentRowId: string | null;
  feeRazorpayPaymentId: string | null;
  savedFeePaise: number | null;
  applicationCount: number;
  productLineCount: number;
};

function selectRows() {
  return (
    db
      .select(rowColumns)
      .from(deals)
      .innerJoin(brand, eq(brand.id, deals.brandId))
      .leftJoin(brandBilling, eq(brandBilling.userId, deals.brandId))
      .leftJoin(creator, eq(creator.id, deals.creatorId))
      .leftJoin(ownerHiddenDeals, eq(ownerHiddenDeals.dealId, deals.id))
      // A deal has at most one captured ValueSkins fee payment (a unique index), so no row repeats.
      .leftJoin(
        payments,
        and(
          eq(payments.dealId, deals.id),
          eq(payments.type, 'COMMISSION'),
          eq(payments.status, 'CAPTURED'),
        ),
      )
  );
}

/** Missing fees are asked of Razorpay at most this many at a time. */
const FEE_FETCH_CONCURRENCY = 5;

/**
 * Razorpay's fee on each row's captured fee payment (SPEC 12a): the fee saved at capture, or, when
 * none valid was saved, Razorpay's answer. A row without a captured fee payment has no entry.
 */
async function razorpayFeesOf(
  rows: RowData[],
  razorpay: OwnerRazorpay,
): Promise<Map<string, Maybe<number>>> {
  const fees = new Map<string, Maybe<number>>();
  const missing: RowData[] = [];
  for (const r of rows) {
    if (r.feePaymentRowId === null) continue;
    if (isValidFee(r.savedFeePaise)) fees.set(r.deal.id, r.savedFeePaise);
    else if (r.feeRazorpayPaymentId === null) fees.set(r.deal.id, UNAVAILABLE);
    else missing.push(r);
  }
  for (let i = 0; i < missing.length; i += FEE_FETCH_CONCURRENCY) {
    const batch = missing.slice(i, i + FEE_FETCH_CONCURRENCY);
    const results = await Promise.all(
      batch.map((r) => razorpay.paymentFee(r.feeRazorpayPaymentId!)),
    );
    batch.forEach((r, j) => fees.set(r.deal.id, results[j]!));
  }
  return fees;
}

/** Every invoice and payment record number of these deals, oldest first. */
async function invoicesOf(dealIds: string[]): Promise<Map<string, OwnerDealRow['invoices']>> {
  const byDeal = new Map<string, OwnerDealRow['invoices']>();
  if (dealIds.length === 0) return byDeal;
  const rows = await db
    .select({ dealId: invoices.dealId, kind: invoices.kind, number: invoices.number })
    .from(invoices)
    .where(inArray(invoices.dealId, dealIds))
    .orderBy(asc(invoices.issuedAt), asc(invoices.id));
  for (const row of rows) {
    const list = byDeal.get(row.dealId) ?? [];
    list.push({ kind: row.kind, number: row.number });
    byDeal.set(row.dealId, list);
  }
  return byDeal;
}

/** Where a products deal's latest shipment and latest return stand; none for any other kind. */
interface BarterStatus {
  shipment: ShipmentStatus | null;
  productReturn: ReturnStatus | null;
}

/** The latest shipment and return of the products deals among these rows, two queries in all. */
async function barterStatusesOf(rows: RowData[]): Promise<Map<string, BarterStatus>> {
  const ids = rows.filter((r) => r.deal.kind === 'BARTER_PRODUCTS').map((r) => r.deal.id);
  const [shipments, returns] = await Promise.all([
    latestShipmentStatuses(ids),
    latestReturnStatuses(ids),
  ]);
  return new Map(
    ids.map((id) => [
      id,
      { shipment: shipments.get(id) ?? null, productReturn: returns.get(id) ?? null },
    ]),
  );
}

function toRow(
  r: RowData,
  invoiceList: OwnerDealRow['invoices'],
  fee: Maybe<number> | undefined,
  barter: BarterStatus | undefined,
): OwnerDealRow {
  const d = r.deal;
  const feePaise = fee === undefined || fee === UNAVAILABLE ? null : fee;
  return {
    id: d.id,
    shortId: d.shortId,
    title: d.title,
    status: d.status,
    hidden: r.hiddenAt !== null,
    hiddenAt: iso(r.hiddenAt),
    brand: r.brandDeletedAt
      ? { username: DELETED_USER_NAME, name: null, billingName: null, gstin: null }
      : {
          username: r.brandUsername,
          name: r.brandName,
          billingName: r.billingName,
          gstin: r.gstin,
        },
    creator:
      r.creatorUsername === null
        ? null
        : r.creatorDeletedAt
          ? { username: DELETED_USER_NAME, name: null }
          : { username: r.creatorUsername, name: r.creatorName },
    applicationCount: r.applicationCount,
    kind: d.kind,
    productDisposition: d.kind === 'BARTER_PRODUCTS' ? d.productDisposition : null,
    productLineCount: r.productLineCount,
    latestShipmentStatus: barter?.shipment ?? null,
    latestReturnStatus: barter?.productReturn ?? null,
    budgetPaise: d.budgetPaise,
    creatorAmountPaise: d.creatorAmountPaise,
    advancePaise: d.advancePaise,
    finalPaise: d.finalPaise,
    commissionBasePaise: d.commissionBasePaise,
    commissionGstPaise: d.commissionGstPaise,
    commissionTotalPaise: d.commissionTotalPaise,
    createdAt: d.createdAt.toISOString(),
    publishedAt: iso(d.publishedAt),
    confirmedAt: iso(d.confirmedAt),
    commissionPaidAt: iso(d.commissionPaidAt),
    advancePaidAt: iso(d.advancePaidAt),
    completedAt: iso(d.completedAt),
    invoices: invoiceList,
    razorpayFeePaise: feePaise,
    netPaise:
      feePaise === null || d.commissionBasePaise === null
        ? null
        : netAfterFeesPaise(d.commissionBasePaise, feePaise),
    razorpayFeeUnavailable: fee === UNAVAILABLE,
  };
}

/**
 * GET /api/owner/deals (SPEC 12a): every deal, drafts included, newest first, 25 a page. The range
 * is on the deal's creation date. Hidden deals are left out unless `showHidden` is `true`.
 */
export async function listOwnerDeals(
  query: OwnerDealListQuery,
  razorpay: OwnerRazorpay,
  pageSize: number = OWNER_DEALS_PAGE,
): Promise<OwnerDealListResponse> {
  const filters: SQL[] = [];
  const kind = ownerKindOf(query);
  const range = query.from && query.to ? { from: query.from, to: query.to } : null;
  const instants = ownerRangeInstants(range);
  if (instants) {
    filters.push(gte(deals.createdAt, instants.start), lt(deals.createdAt, instants.end));
  }
  const ofKind = kindCondition(kind);
  if (ofKind) filters.push(ofKind);
  if (query.status) filters.push(eq(deals.status, query.status));
  // The people drawers: one creator's deals, or one brand's.
  if (query.creatorId) filters.push(eq(deals.creatorId, query.creatorId));
  if (query.brandId) filters.push(eq(deals.brandId, query.brandId));
  if (query.q) {
    const contains = `%${escapeLike(query.q)}%`;
    filters.push(
      or(
        like(deals.shortId, `${escapeLike(query.q.toUpperCase())}%`),
        // A deleted account's anonymized username is never searched.
        and(isNull(brand.deletedAt), ilike(brand.username, contains)),
        and(isNull(creator.deletedAt), ilike(creator.username, contains)),
      )!,
    );
  }
  if (query.showHidden !== 'true') filters.push(notHiddenFromOwner);
  const where = filters.length ? and(...filters) : undefined;

  const after = query.cursor ? decodeCursor(query.cursor, { needsTime: false }) : null;
  const pageWhere = after ? and(where, lt(deals.id, after.i)) : where;

  const [rows, [totalRow]] = await Promise.all([
    selectRows()
      .where(pageWhere)
      .orderBy(desc(deals.id))
      .limit(pageSize + 1),
    db
      .select({ n: count() })
      .from(deals)
      .innerJoin(brand, eq(brand.id, deals.brandId))
      .leftJoin(creator, eq(creator.id, deals.creatorId))
      .where(where),
  ]);

  const page = rows.slice(0, pageSize);
  const [invoiceMap, fees, barter] = await Promise.all([
    invoicesOf(page.map((r) => r.deal.id)),
    razorpayFeesOf(page, razorpay),
    barterStatusesOf(page),
  ]);
  const last = page[page.length - 1];
  return {
    kind,
    items: page.map((r) =>
      toRow(r, invoiceMap.get(r.deal.id) ?? [], fees.get(r.deal.id), barter.get(r.deal.id)),
    ),
    nextCursor: rows.length > pageSize && last ? encodeCursor({ i: last.deal.id }) : null,
    total: totalRow?.n ?? 0,
  };
}

/**
 * GET /api/owner/deals/:id (SPEC 12a): read only, hidden or not. The records are the same as the
 * admin deal page's (`loadDealActivity`); UPI IDs appear only masked, and a products deal's
 * address only as initials, city and state. A deal of a kind other than the deal type filter's is
 * a 404, as an unknown deal is.
 */
export async function getOwnerDeal(
  rawId: unknown,
  razorpay: OwnerRazorpay,
  env: ShippingKeyEnv,
  kind: OwnerKindFilter = 'ALL',
  now: Date = new Date(),
): Promise<OwnerDealDetailResponse> {
  const deal = await findDeal(parseId(rawId));
  if (!deal || (kind !== 'ALL' && deal.kind !== kind)) throw notFound();
  const isProducts = deal.kind === 'BARTER_PRODUCTS';

  const [[row], invoiceMap, activity, uploads, products, shipments, returns] = await Promise.all([
    selectRows().where(eq(deals.id, deal.id)).limit(1),
    invoicesOf([deal.id]),
    loadDealActivity(deal),
    db
      .select({ link: contentUploads.link, uploadedAt: contentUploads.uploadedAt })
      .from(contentUploads)
      .where(eq(contentUploads.dealId, deal.id))
      .orderBy(asc(contentUploads.uploadedAt), asc(contentUploads.id)),
    loadDealProducts(deal.id),
    isProducts ? listShipments(deal.id) : [],
    isProducts ? listReturns(deal.id) : [],
  ]);
  if (!row) throw notFound();
  const fees = await razorpayFeesOf([row], razorpay);

  const barter = (await barterStatusesOf([row])).get(deal.id);
  return {
    kind,
    deal: toRow(row, invoiceMap.get(deal.id) ?? [], fees.get(deal.id), barter),
    contentLink: deal.contentLink,
    contentUploads: uploads.map((u) => ({ link: u.link, uploadedAt: u.uploadedAt.toISOString() })),
    ...activity,
    shippingAddress: await shippingSummary(env, deal),
    products,
    productValueInformation:
      isProducts && deal.productValuePaise !== null
        ? { retailPricePaise: deal.productValuePaise, informationOnly: true }
        : null,
    shipments,
    returns,
    barter:
      deal.kind === 'PAID'
        ? null
        : {
            courierPartner: isProducts ? deal.courierPartner : null,
            shipWithinDays: isProducts ? deal.shipWithinDays : null,
            contentDueDays: isProducts ? deal.contentDueDays : null,
            shipByDate: isProducts ? deal.shipByDate : null,
            shippingOverdue: shippingOverdue(
              {
                status: deal.status,
                kind: deal.kind,
                shipByDate: deal.shipByDate,
                latestShipment: latestShipmentStatus(shipments),
              },
              now,
            ),
          },
  };
}
