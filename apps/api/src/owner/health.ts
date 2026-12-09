import {
  OWNER_HEALTH_ROWS_SHOWN,
  type EmailProvider,
  type OwnerDateRange,
  type OwnerHealthResponse,
  type OwnerKindFilter,
} from '@valueskins/shared';
import { and, count, desc, eq, gte, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  deals,
  directPayments,
  disputes,
  emailLog,
  payments,
  webhookEvents,
} from '../db/schema/index.js';
import { loadBarterAlerts, type BarterAlertDeal } from './barterAlerts.js';
import { notHiddenFromOwner } from './hidden.js';
import { kindCondition } from './kind.js';
import { ownerRangeInstants } from './range.js';

/** An event younger than this may still be in flight; the webhook sweeper waits as long (SPEC 14). */
export const WEBHOOK_GRACE_MS = 2 * 60 * 1000;

/** A range condition on one timestamp column, or nothing for all time. */
function within(column: Parameters<typeof gte>[0], range: OwnerDateRange | null): SQL[] {
  const instants = ownerRangeInstants(range);
  return instants ? [gte(column, instants.start), lt(column, instants.end)] : [];
}

/**
 * GET /api/owner/health?from=&to= (SPEC 12a): what went wrong. Everything is for the range except
 * open disputes and the four barter alerts, which are always right now. Anything that has a deal
 * leaves hidden deals out and follows the deal type filter; webhook events and emails with no deal
 * never do.
 */
export async function ownerHealth(
  range: OwnerDateRange | null,
  now: Date,
  kind: OwnerKindFilter = 'ALL',
): Promise<OwnerHealthResponse> {
  const shown = OWNER_HEALTH_ROWS_SHOWN;
  const ofKind = kindCondition(kind);

  const disputeWhere = and(eq(disputes.status, 'OPEN'), notHiddenFromOwner, ofKind);
  const paymentWhere = and(
    eq(payments.status, 'FAILED'),
    ...within(payments.updatedAt, range),
    notHiddenFromOwner,
    ofKind,
  );
  const notReceivedWhere = and(
    isNotNull(directPayments.disputedAt),
    ...within(directPayments.disputedAt, range),
    notHiddenFromOwner,
    ofKind,
  );
  // An email with no deal has nothing to hide, and the hidden-deal test passes for it.
  const emailWhere = and(
    eq(emailLog.status, 'FAILED'),
    ...within(emailLog.createdAt, range),
    notHiddenFromOwner,
    // An email with no deal has no kind, so it always counts.
    ofKind ? or(isNull(deals.id), ofKind) : undefined,
  );
  const graceEnd = new Date(now.getTime() - WEBHOOK_GRACE_MS);
  const neverProcessed = and(
    isNull(webhookEvents.error),
    isNull(webhookEvents.processedAt),
    lt(webhookEvents.receivedAt, graceEnd),
  );
  const webhookWhere = and(
    or(isNotNull(webhookEvents.error), neverProcessed),
    ...within(webhookEvents.receivedAt, range),
  );

  const [
    [disputeCount],
    disputeRows,
    [paymentCount],
    paymentRows,
    [notReceivedCount],
    notReceivedRows,
    emailProviders,
    emailRows,
    [webhookCounts],
    webhookRows,
    alerts,
  ] = await Promise.all([
    db
      .select({ n: count() })
      .from(disputes)
      .innerJoin(deals, eq(deals.id, disputes.dealId))
      .where(disputeWhere),
    db
      .select({
        dealId: disputes.dealId,
        shortId: deals.shortId,
        subject: disputes.subject,
        raisedAt: disputes.createdAt,
      })
      .from(disputes)
      .innerJoin(deals, eq(deals.id, disputes.dealId))
      .where(disputeWhere)
      .orderBy(desc(disputes.createdAt), desc(disputes.id))
      .limit(shown),

    db
      .select({ n: count() })
      .from(payments)
      .innerJoin(deals, eq(deals.id, payments.dealId))
      .where(paymentWhere),
    db
      .select({
        dealId: payments.dealId,
        shortId: deals.shortId,
        amountPaise: payments.amountPaise,
        reason: payments.failureReason,
        failedAt: payments.updatedAt,
      })
      .from(payments)
      .innerJoin(deals, eq(deals.id, payments.dealId))
      .where(paymentWhere)
      .orderBy(desc(payments.updatedAt), desc(payments.id))
      .limit(shown),

    db
      .select({ n: count() })
      .from(directPayments)
      .innerJoin(deals, eq(deals.id, directPayments.dealId))
      .where(notReceivedWhere),
    db
      .select({
        dealId: directPayments.dealId,
        shortId: deals.shortId,
        stage: directPayments.stage,
        amountPaise: directPayments.amountPaise,
        reason: directPayments.disputeReason,
        markedAt: directPayments.disputedAt,
      })
      .from(directPayments)
      .innerJoin(deals, eq(deals.id, directPayments.dealId))
      .where(notReceivedWhere)
      .orderBy(desc(directPayments.disputedAt), desc(directPayments.id))
      .limit(shown),

    db
      .select({ provider: emailLog.provider, n: count() })
      .from(emailLog)
      .leftJoin(deals, eq(deals.id, emailLog.dealId))
      .where(emailWhere)
      .groupBy(emailLog.provider),
    db
      .select({
        id: emailLog.id,
        dealId: emailLog.dealId,
        shortId: deals.shortId,
        template: emailLog.template,
        provider: emailLog.provider,
        createdAt: emailLog.createdAt,
      })
      .from(emailLog)
      .leftJoin(deals, eq(deals.id, emailLog.dealId))
      .where(emailWhere)
      .orderBy(desc(emailLog.createdAt), desc(emailLog.id))
      .limit(shown),

    db
      .select({
        withError: sql<number>`(count(*) filter (where ${isNotNull(webhookEvents.error)}))::int`,
        neverProcessed: sql<number>`(count(*) filter (where ${neverProcessed}))::int`,
      })
      .from(webhookEvents)
      .where(webhookWhere),
    // Not the payload and not the error text: only that it failed, and when.
    db
      .select({
        id: webhookEvents.id,
        eventType: webhookEvents.eventType,
        hasError: sql<boolean>`(${isNotNull(webhookEvents.error)})`,
        receivedAt: webhookEvents.receivedAt,
      })
      .from(webhookEvents)
      .where(webhookWhere)
      .orderBy(desc(webhookEvents.receivedAt), desc(webhookEvents.id))
      .limit(shown),
    loadBarterAlerts(now, kind),
  ]);

  const alertSection = (list: BarterAlertDeal[]) => ({
    total: list.length,
    rows: list.slice(0, shown).map((d) => ({
      dealId: d.id,
      shortId: d.shortId,
      title: d.title,
      brandUsername: d.brandUsername,
      creatorUsername: d.creatorUsername,
      startedAt: d.startedAt.toISOString(),
    })),
  });

  const byProvider = emailProviders
    .map((r) => ({ provider: r.provider as EmailProvider | null, count: r.n }))
    .sort((a, b) => b.count - a.count || String(a.provider).localeCompare(String(b.provider)));

  return {
    kind,
    range: { from: range?.from ?? null, to: range?.to ?? null },
    openDisputes: {
      total: disputeCount?.n ?? 0,
      rows: disputeRows.map((r) => ({
        dealId: r.dealId,
        shortId: r.shortId,
        subject: r.subject,
        raisedAt: r.raisedAt.toISOString(),
      })),
    },
    failedPayments: {
      total: paymentCount?.n ?? 0,
      rows: paymentRows.map((r) => ({
        dealId: r.dealId,
        shortId: r.shortId,
        amountPaise: r.amountPaise,
        reason: r.reason,
        failedAt: r.failedAt.toISOString(),
      })),
    },
    notReceived: {
      total: notReceivedCount?.n ?? 0,
      rows: notReceivedRows.map((r) => ({
        dealId: r.dealId,
        shortId: r.shortId,
        stage: r.stage,
        amountPaise: r.amountPaise,
        reason: r.reason,
        markedAt: r.markedAt!.toISOString(),
      })),
    },
    failedEmails: {
      total: byProvider.reduce((sum, p) => sum + p.count, 0),
      byProvider,
      rows: emailRows.map((r) => ({
        id: r.id,
        dealId: r.dealId,
        shortId: r.shortId,
        template: r.template,
        provider: r.provider,
        createdAt: r.createdAt.toISOString(),
      })),
    },
    webhooks: {
      withError: webhookCounts?.withError ?? 0,
      neverProcessed: webhookCounts?.neverProcessed ?? 0,
      rows: webhookRows.map((r) => ({
        id: r.id,
        eventType: r.eventType,
        state: r.hasError ? ('ERROR' as const) : ('NOT_PROCESSED' as const),
        receivedAt: r.receivedAt.toISOString(),
      })),
    },
    shippingOverdue: alertSection(alerts.SHIPPING_OVERDUE),
    productsNotReceived: alertSection(alerts.PRODUCTS_NOT_RECEIVED),
    returnsNotReceived: alertSection(alerts.RETURNS_NOT_RECEIVED),
    addressMissing: alertSection(alerts.ADDRESS_MISSING),
  };
}
