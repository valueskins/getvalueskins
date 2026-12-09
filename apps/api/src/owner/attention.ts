import {
  OWNER_ATTENTION_DAYS,
  OWNER_ATTENTION_DEAL_IDS,
  OWNER_PROGRESS_GROUPS,
  type OwnerAttentionItem,
  type OwnerAttentionResponse,
  type OwnerKindFilter,
} from '@valueskins/shared';
import { and, count, desc, eq, gte, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  deals,
  directPayments,
  disputes,
  emailLog,
  payments,
  webhookEvents,
} from '../db/schema/index.js';
import { loadBarterAlerts, BARTER_ALERT_TYPES } from './barterAlerts.js';
import { WEBHOOK_GRACE_MS } from './health.js';
import { notHiddenFromOwner } from './hidden.js';
import { kindCondition } from './kind.js';
import { loadProgressBuckets } from './progress.js';
import { toSafeInteger } from './summary.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** At most this many ids, in the order given, with no id twice. */
function firstIds(ids: ReadonlyArray<string | null>): string[] {
  const seen = new Set<string>();
  for (const id of ids) {
    if (id && !seen.has(id)) seen.add(id);
    if (seen.size === OWNER_ATTENTION_DEAL_IDS) break;
  }
  return [...seen];
}

/**
 * GET /api/owner/attention (SPEC 12a): what needs the owner, always right now. Hidden deals are
 * left out, and only items that exist are listed. Failed fee payments and failed emails count the
 * last 7 days; webhook events with a problem too. Money owed is listed for each stage. The four
 * barter alerts list the deals they cover and no amount. Everything that belongs to a deal follows
 * the deal type filter; webhook events and emails with no deal never do.
 */
export async function ownerAttention(
  now: Date,
  kind: OwnerKindFilter = 'ALL',
): Promise<OwnerAttentionResponse> {
  const ofKind = kindCondition(kind);
  const since = new Date(now.getTime() - OWNER_ATTENTION_DAYS * DAY_MS);
  const graceEnd = new Date(now.getTime() - WEBHOOK_GRACE_MS);
  const items: OwnerAttentionItem[] = [];

  const buckets = await loadProgressBuckets(now, kind);
  for (const { key } of OWNER_PROGRESS_GROUPS) {
    const group = buckets.get(key)!;
    if (group.length > 0) {
      const ordered = [...group].sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
      items.push({
        type: 'OWED_TO_CREATORS',
        group: key,
        count: group.length,
        amountPaise: group.reduce((sum, d) => sum + d.owedPaise, 0),
        dealIds: firstIds(ordered.map((d) => d.id)),
      });
    }
  }

  const disputeWhere = and(eq(disputes.status, 'OPEN'), notHiddenFromOwner, ofKind);
  const failedFeeWhere = and(
    eq(payments.status, 'FAILED'),
    gte(payments.updatedAt, since),
    notHiddenFromOwner,
    ofKind,
  );
  // Marked "Not received" and not replaced: no live record is left for that deal and stage.
  const notReceivedWhere = and(
    isNotNull(directPayments.disputedAt),
    notHiddenFromOwner,
    ofKind,
    sql`not exists (select 1 from direct_payments live where live.deal_id = ${directPayments.dealId} and live.stage = ${directPayments.stage} and live.disputed_at is null)`,
  );
  const emailWhere = and(
    eq(emailLog.status, 'FAILED'),
    gte(emailLog.createdAt, since),
    notHiddenFromOwner,
    // An email with no deal has no kind, so it always counts.
    ofKind ? or(isNull(deals.id), ofKind) : undefined,
  );
  const neverProcessed = and(
    isNull(webhookEvents.error),
    isNull(webhookEvents.processedAt),
    lt(webhookEvents.receivedAt, graceEnd),
  );
  const webhookWhere = and(
    gte(webhookEvents.receivedAt, since),
    or(isNotNull(webhookEvents.error), neverProcessed),
  );

  const [
    [disputeCount],
    disputeIds,
    [feeStats],
    feeIds,
    [notReceivedStats],
    notReceivedIds,
    [emailStats],
    emailIds,
    [webhookCount],
  ] = await Promise.all([
    db
      .select({ n: count() })
      .from(disputes)
      .innerJoin(deals, eq(deals.id, disputes.dealId))
      .where(disputeWhere),
    db
      .select({ dealId: disputes.dealId })
      .from(disputes)
      .innerJoin(deals, eq(deals.id, disputes.dealId))
      .where(disputeWhere)
      .orderBy(disputes.createdAt, disputes.id)
      .limit(OWNER_ATTENTION_DEAL_IDS * 4),
    db
      .select({ n: count(), total: sql<string>`coalesce(sum(${payments.amountPaise}), 0)::text` })
      .from(payments)
      .innerJoin(deals, eq(deals.id, payments.dealId))
      .where(failedFeeWhere),
    db
      .select({ dealId: payments.dealId })
      .from(payments)
      .innerJoin(deals, eq(deals.id, payments.dealId))
      .where(failedFeeWhere)
      .orderBy(desc(payments.updatedAt), payments.id)
      .limit(OWNER_ATTENTION_DEAL_IDS * 4),
    db
      .select({
        n: count(),
        total: sql<string>`coalesce(sum(${directPayments.amountPaise}), 0)::text`,
      })
      .from(directPayments)
      .innerJoin(deals, eq(deals.id, directPayments.dealId))
      .where(notReceivedWhere),
    db
      .select({ dealId: directPayments.dealId })
      .from(directPayments)
      .innerJoin(deals, eq(deals.id, directPayments.dealId))
      .where(notReceivedWhere)
      .orderBy(desc(directPayments.disputedAt), directPayments.id)
      .limit(OWNER_ATTENTION_DEAL_IDS * 4),
    db
      .select({ n: count() })
      .from(emailLog)
      .leftJoin(deals, eq(deals.id, emailLog.dealId))
      .where(emailWhere),
    db
      .select({ dealId: emailLog.dealId })
      .from(emailLog)
      .leftJoin(deals, eq(deals.id, emailLog.dealId))
      .where(emailWhere)
      .orderBy(desc(emailLog.createdAt), emailLog.id)
      .limit(OWNER_ATTENTION_DEAL_IDS * 4),
    db.select({ n: count() }).from(webhookEvents).where(webhookWhere),
  ]);

  const add = (
    type: OwnerAttentionItem['type'],
    n: number | undefined,
    amount: string | null,
    ids: ReadonlyArray<string | null>,
  ) => {
    if (!n) return;
    items.push({
      type,
      group: null,
      count: n,
      amountPaise: amount === null ? null : toSafeInteger(amount),
      dealIds: firstIds(ids),
    });
  };
  add(
    'OPEN_DISPUTES',
    disputeCount?.n,
    null,
    disputeIds.map((r) => r.dealId),
  );
  add(
    'FAILED_FEE_PAYMENTS',
    feeStats?.n,
    feeStats?.total ?? '0',
    feeIds.map((r) => r.dealId),
  );
  add(
    'NOT_RECEIVED',
    notReceivedStats?.n,
    notReceivedStats?.total ?? '0',
    notReceivedIds.map((r) => r.dealId),
  );
  add(
    'FAILED_EMAILS',
    emailStats?.n,
    null,
    emailIds.map((r) => r.dealId),
  );
  add('WEBHOOK_PROBLEMS', webhookCount?.n, null, []);

  const alerts = await loadBarterAlerts(now, kind);
  for (const type of BARTER_ALERT_TYPES) {
    add(
      type,
      alerts[type].length,
      null,
      alerts[type].map((d) => d.id),
    );
  }
  return { kind, items: items.filter((i) => i.count > 0) };
}
