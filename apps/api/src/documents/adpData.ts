import {
  invoiceSnapshotSchema,
  type CommissionSnapshot,
  type DirectPaymentView,
  type PaymentRecordSnapshot,
  type ReturnView,
  type ShipmentView,
} from '@valueskins/shared';
import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  brandBilling,
  contentUploads,
  dealEvents,
  dealProducts,
  dealShippingAddresses,
  deals,
  invoices,
  payments,
  users,
} from '../db/schema/index.js';
import { notFound } from '../deals/access.js';
import { DELETED_USER_NAME } from '../deals/dealView.js';
import { eventKind, eventRefundReference } from '../deals/eventView.js';
import type { Deal } from '../deals/stateMachine.js';
import { listDirectPaymentRows, toDirectPaymentView } from '../directPayments/view.js';
import { listReturns } from '../shipping/returnView.js';
import { listShipments } from '../shipping/shipmentView.js';

export interface AdpParty {
  username: string;
  name: string;
  instagramUserId: string | null;
  deleted: boolean;
}

/** Everything the deal report (SPEC 17) is built from. */
export interface AdpData {
  deal: Deal;
  brand: AdpParty;
  brandBilling: { billingName: string; gstin: string | null } | null;
  creator: AdpParty | null;
  /** The products of a products deal, in the order the brand listed them. */
  products: Array<{ name: string; quantity: number }>;
  /** Where the products went: the city and state only, never the rest of the address. */
  creatorPlace: { city: string; state: string } | null;
  shipments: ShipmentView[];
  returns: ReturnView[];
  /** In the order commission invoice, advance payment record, final payment record. */
  invoices: {
    commission: CommissionSnapshot | null;
    advance: PaymentRecordSnapshot | null;
    final: PaymentRecordSnapshot | null;
  };
  uploads: Array<{ link: string; uploadedAt: Date }>;
  feedbacks: Array<{ text: string; at: Date }>;
  /** Every direct payment record, disputed and awaiting ones included, oldest first. */
  directPayments: DirectPaymentView[];
  payments: Array<{
    type: string;
    razorpayPaymentId: string | null;
    amountPaise: number;
    feePaise: number | null;
    taxPaise: number | null;
  }>;
  events: Array<{
    /** What happened: a status change as "A to B", or a record that left the status as it was. */
    change: string;
    actor: string;
    note: string | null;
    /** An admin cancel's manual refund reference. */
    refundReference: string | null;
    at: Date;
  }>;
}

/** One line for the event timeline: a status change, or a record that did not move the deal. */
function describeChange(event: typeof dealEvents.$inferSelect, barter: boolean): string {
  const kind = eventKind(event);
  const meta = (event.metadata ?? {}) as { stage?: string; returnId?: string };
  // A barter deal has one payment, so it has no stage to name.
  const stage = barter ? '' : meta.stage === 'FINAL' ? ' (final)' : ' (advance)';
  switch (kind) {
    case 'TRANSITION': {
      const change = `${event.fromStatus} to ${event.toStatus}`;
      if (event.toStatus === 'PRODUCT_RECEIVED') return `Products received (${change})`;
      // The brand confirming the return can be what completes the deal.
      if (event.toStatus === 'COMPLETED' && meta.returnId) return `Products returned (${change})`;
      return change;
    }
    case 'SHIPMENT_RECORDED':
      return 'Products shipped';
    case 'SHIPMENT_NOT_RECEIVED':
      return 'Products not received';
    case 'RETURN_RECORDED':
      return 'Return recorded';
    case 'RETURN_CONFIRMED':
      return 'Products returned';
    case 'RETURN_NOT_RECEIVED':
      return 'Return not received back';
    case 'PAYMENT_RECORDED':
      return `Payment recorded${stage}`;
    case 'PAYMENT_CONFIRMED':
      return `Payment confirmed${stage}`;
    case 'PAYMENT_NOT_RECEIVED':
      return `Payment marked not received${stage}`;
    case 'FEE_CAPTURED_DEAL_CHANGED':
      return 'Fee paid after the deal changed';
    case 'EXTRA_PAYMENT_ON_PAID_ORDER':
      return 'Extra payment on a paid order';
    case 'FEE_AMOUNT_MISMATCH':
      return 'Fee amount did not match';
  }
}

function party(row: typeof users.$inferSelect | undefined): AdpParty | null {
  if (!row) return null;
  return {
    username: row.deletedAt ? 'Deleted user' : row.username,
    name: row.deletedAt ? 'Deleted user' : row.name,
    instagramUserId: row.deletedAt ? null : row.instagramUserId,
    deleted: row.deletedAt !== null,
  };
}

/** Loads the deal report's data from the database. Missing parts come back empty, never as errors. */
export async function loadAdpData(dealId: string): Promise<AdpData> {
  const [deal] = await db.select().from(deals).where(eq(deals.id, dealId)).limit(1);
  if (!deal) throw notFound();

  const userIds = deal.creatorId ? [deal.brandId, deal.creatorId] : [deal.brandId];
  const userRows = await db.select().from(users).where(inArray(users.id, userIds));
  const byId = new Map(userRows.map((u) => [u.id, u]));
  const brand = party(byId.get(deal.brandId));
  if (!brand) throw new Error(`deal ${deal.shortId} has no brand`);
  const creator = deal.creatorId ? party(byId.get(deal.creatorId)) : null;

  const [billing] = await db
    .select()
    .from(brandBilling)
    .where(eq(brandBilling.userId, deal.brandId))
    .limit(1);

  const invoiceRows = await db.select().from(invoices).where(eq(invoices.dealId, dealId));
  const snapshotOf = <
    K extends 'COMMISSION_TAX_INVOICE' | 'ADVANCE_PAYMENT_RECORD' | 'FINAL_PAYMENT_RECORD',
  >(
    kind: K,
  ) => {
    const row = invoiceRows.find((r) => r.kind === kind);
    if (!row) return null;
    const snapshot = invoiceSnapshotSchema.parse(row.snapshot);
    return snapshot as Extract<typeof snapshot, { kind: K }>;
  };

  const uploads = await db
    .select({ link: contentUploads.link, uploadedAt: contentUploads.uploadedAt })
    .from(contentUploads)
    .where(eq(contentUploads.dealId, dealId))
    .orderBy(asc(contentUploads.uploadedAt), asc(contentUploads.id));

  const eventRows = await db
    .select({ event: dealEvents, actorUsername: users.username, actorDeleted: users.deletedAt })
    .from(dealEvents)
    .leftJoin(users, eq(users.id, dealEvents.actorId))
    .where(eq(dealEvents.dealId, dealId))
    .orderBy(asc(dealEvents.createdAt), asc(dealEvents.id));

  const paymentRows = await db
    .select()
    .from(payments)
    .where(eq(payments.dealId, dealId))
    .orderBy(asc(payments.createdAt));
  const directPaymentRows = await listDirectPaymentRows(dealId);

  const products = await db
    .select({ name: dealProducts.name, quantity: dealProducts.quantity })
    .from(dealProducts)
    .where(eq(dealProducts.dealId, dealId))
    .orderBy(asc(dealProducts.position));
  // Only the plain columns are read: the record never decrypts an address (BARTER_PLAN section 8).
  const [place] = await db
    .select({ city: dealShippingAddresses.city, state: dealShippingAddresses.state })
    .from(dealShippingAddresses)
    .where(eq(dealShippingAddresses.dealId, dealId))
    .limit(1);

  // The brand's billing as the fee's tax invoice froze it, so the deal record re-renders the same
  // after the brand deletes their account (DELETE /me removes brand_billing). Only a deal paid before
  // invoicing shipped has no invoice; it falls back to the live row.
  const commission = snapshotOf('COMMISSION_TAX_INVOICE');
  const frozenBilling = commission
    ? { billingName: commission.buyer.billingName, gstin: commission.buyer.gstin }
    : null;

  return {
    deal,
    brand,
    brandBilling:
      frozenBilling ??
      (billing ? { billingName: billing.billingName, gstin: billing.gstin } : null),
    creator,
    products,
    creatorPlace: place ?? null,
    shipments: await listShipments(dealId),
    returns: await listReturns(dealId),
    invoices: {
      commission,
      advance: snapshotOf('ADVANCE_PAYMENT_RECORD'),
      final: snapshotOf('FINAL_PAYMENT_RECORD'),
    },
    uploads,
    // Each revision request stores the feedback text as the event note (the deal row keeps only the latest).
    feedbacks: eventRows
      .filter((r) => r.event.toStatus === 'REVISION_REQUESTED' && r.event.note)
      .map((r) => ({ text: r.event.note as string, at: r.event.createdAt })),
    directPayments: directPaymentRows.map(toDirectPaymentView),
    payments: paymentRows
      .filter((p) => p.status === 'CAPTURED')
      .map((p) => ({
        type: p.type,
        razorpayPaymentId: p.razorpayPaymentId,
        amountPaise: p.amountPaise,
        feePaise: p.razorpayFeePaise,
        taxPaise: p.razorpayTaxPaise,
      })),
    events: eventRows.map((r) => ({
      change: describeChange(r.event, deal.kind !== 'PAID'),
      actor:
        r.event.actorType === 'SYSTEM'
          ? 'System'
          : r.actorUsername
            ? r.actorDeleted
              ? DELETED_USER_NAME
              : `@${r.actorUsername}`
            : r.event.actorType === 'ADMIN'
              ? 'Admin'
              : 'Unknown',
      note: r.event.note,
      refundReference: eventRefundReference(r.event),
      at: r.event.createdAt,
    })),
  };
}
