import type {
  AdminEmail,
  AdminPayment,
  DealEvent,
  DirectPaymentView,
  DisputeView,
} from '@valueskins/shared';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { dealEvents, emailLog, invoices, payments, users } from '../db/schema/index.js';
import { eventColumns, toEventView } from '../deals/eventView.js';
import type { Deal } from '../deals/stateMachine.js';
import { listDealDisputeViews } from '../disputes/disputes.service.js';
import { listDirectPaymentRows, toDirectPaymentView } from '../directPayments/view.js';

/** The emails shown on a detail view: the newest ones, the full history is GET /deals/:id/emails. */
export const DETAIL_EMAIL_LIMIT = 200;

/** `%` and `_` are LIKE wildcards; a search is plain text. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Everything that happened on a deal, read only, for the admin and owner deal pages. */
export interface DealActivity {
  events: DealEvent[];
  payments: AdminPayment[];
  /** UPI IDs only masked (`toDirectPaymentView`). */
  directPayments: DirectPaymentView[];
  emails: AdminEmail[];
  disputes: DisputeView[];
}

/**
 * The history, Razorpay payments (with the invoice each produced), direct UPI payment records,
 * newest emails and disputes of a deal. Shared by GET /admin/deals/:id (SPEC 12) and
 * GET /owner/deals/:id (SPEC 12a), so both show the same records.
 */
export async function loadDealActivity(deal: Deal): Promise<DealActivity> {
  const [events, paymentRows, directPaymentRows, emailRows, disputeRows] = await Promise.all([
    db
      .select(eventColumns)
      .from(dealEvents)
      .leftJoin(users, eq(users.id, dealEvents.actorId))
      .where(eq(dealEvents.dealId, deal.id))
      .orderBy(asc(dealEvents.id)),
    db
      .select({ payment: payments, invoiceNumber: invoices.number })
      .from(payments)
      .leftJoin(invoices, eq(invoices.paymentId, payments.id))
      .where(eq(payments.dealId, deal.id))
      .orderBy(asc(payments.id)),
    listDirectPaymentRows(deal.id),
    db
      .select()
      .from(emailLog)
      .where(eq(emailLog.dealId, deal.id))
      .orderBy(desc(emailLog.id))
      .limit(DETAIL_EMAIL_LIMIT),
    listDealDisputeViews(deal.id),
  ]);

  return {
    events: events.map((r) => toEventView(r, deal)),
    payments: paymentRows.map(({ payment: p, invoiceNumber }) => ({
      id: p.id,
      type: p.type,
      status: p.status,
      amountPaise: p.amountPaise,
      razorpayOrderId: p.razorpayOrderId,
      razorpayPaymentId: p.razorpayPaymentId,
      failureReason: p.failureReason,
      capturedAt: p.capturedAt?.toISOString() ?? null,
      razorpayFeePaise: p.razorpayFeePaise,
      razorpayTaxPaise: p.razorpayTaxPaise,
      invoiceNumber,
      createdAt: p.createdAt.toISOString(),
    })),
    directPayments: directPaymentRows.map(toDirectPaymentView),
    emails: emailRows.map((e) => ({
      id: e.id,
      template: e.template,
      subject: e.subject,
      bodyText: e.bodyText,
      toEmail: e.toEmail,
      cc: e.cc ?? [],
      status: e.status,
      provider: e.provider,
      error: e.error,
      attachmentNames: e.attachmentNames ?? [],
      createdAt: e.createdAt.toISOString(),
      sentAt: e.sentAt?.toISOString() ?? null,
    })),
    disputes: disputeRows,
  };
}
