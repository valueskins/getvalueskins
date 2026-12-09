import {
  OWNER_PROGRESS_DEALS_SHOWN,
  OWNER_PROGRESS_GROUPS,
  owedPaise,
  type DealKind,
  type DealStatus,
  type OwnerInProgressResponse,
  type OwnerKindFilter,
  type OwnerProgressDeal,
  type OwnerProgressGroupKey,
} from '@valueskins/shared';
import { and, eq, inArray, isNotNull, isNull, max, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../db/client.js';
import { dealEvents, deals, directPayments, disputes, users } from '../db/schema/index.js';
import { DELETED_USER_NAME } from '../deals/dealView.js';
import { notHiddenFromOwner } from './hidden.js';
import { kindCondition } from './kind.js';
import { OWED_STATUSES } from './people.js';
import { toSafeInteger } from './summary.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const brand = alias(users, 'progress_brand');
const creator = alias(users, 'progress_creator');

/** What decides a deal's group and when it entered it (SPEC 12a). */
export interface ProgressInput {
  status: DealStatus;
  /** `PAID` when missing. */
  kind?: DealKind;
  productReceivedAt?: Date | null;
  commissionPaidAt: Date;
  advancePaidAt: Date | null;
  contentUploadedAt: Date | null;
  approvedAt: Date | null;
  /** When it entered REVISION_REQUESTED: the history row, or the deal's last change as a stand-in. */
  revisionRequestedAt: Date | null;
  /** The live advance and final records the creator has not yet confirmed. */
  unconfirmedAdvanceRecordedAt: Date | null;
  unconfirmedFinalRecordedAt: Date | null;
  /** When the open dispute on the deal was raised, if there is one. */
  openDisputeAt: Date | null;
}

/**
 * Pure: the one group a deal is in, and the moment it entered that stage, or null when the creator
 * is not owed anything on it. An open dispute comes first, so no deal is counted twice. A "Not
 * received" record is not live, so it leaves the deal in advance due or final due.
 */
export function classifyProgress(
  input: ProgressInput,
): { group: OwnerProgressGroupKey; since: Date } | null {
  if (!(OWED_STATUSES as readonly string[]).includes(input.status)) return null;
  if (input.openDisputeAt) return { group: 'DISPUTED', since: input.openDisputeAt };
  switch (input.status) {
    case 'COMMISSION_PAID':
      // A barter deal has no advance: after the fee it is already waiting for the content.
      if (input.kind && input.kind !== 'PAID') {
        return { group: 'CONTENT', since: input.commissionPaidAt };
      }
      return input.unconfirmedAdvanceRecordedAt
        ? { group: 'ADVANCE_RECORDED', since: input.unconfirmedAdvanceRecordedAt }
        : { group: 'ADVANCE_DUE', since: input.commissionPaidAt };
    case 'ADVANCE_PAID':
      return { group: 'ADVANCE_PAID', since: input.advancePaidAt ?? input.commissionPaidAt };
    case 'PRODUCT_RECEIVED':
      return { group: 'CONTENT', since: input.productReceivedAt ?? input.commissionPaidAt };
    case 'CONTENT_UPLOADED':
      return { group: 'CONTENT', since: input.contentUploadedAt ?? input.commissionPaidAt };
    case 'REVISION_REQUESTED':
      return { group: 'CONTENT', since: input.revisionRequestedAt ?? input.commissionPaidAt };
    case 'APPROVED':
      return input.unconfirmedFinalRecordedAt
        ? { group: 'FINAL_RECORDED', since: input.unconfirmedFinalRecordedAt }
        : { group: 'FINAL_DUE', since: input.approvedAt ?? input.commissionPaidAt };
    default:
      return null;
  }
}

/** Whole days from `since` to `now`, never below zero. */
export function daysSince(since: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY_MS));
}

/**
 * GET /api/owner/in-progress (SPEC 12a): what creators are still owed on deals whose ValueSkins fee
 * is paid, by stage, right now. Hidden deals are left out. No UPI ID is selected.
 */
export async function ownerMoneyInProgress(
  now: Date,
  kind: OwnerKindFilter = 'ALL',
): Promise<OwnerInProgressResponse> {
  const buckets = await loadProgressBuckets(now, kind);
  return summarizeProgress(buckets, kind);
}

type ProgressBuckets = Map<OwnerProgressGroupKey, Array<OwnerProgressDeal & { since: number }>>;

/** Every deal that is owed something, in its one group, with no limit on how many (SPEC 12a). */
export async function loadProgressBuckets(
  now: Date,
  kind: OwnerKindFilter = 'ALL',
): Promise<ProgressBuckets> {
  const owedStatuses = sql.join(
    OWED_STATUSES.map((s) => sql`${s}`),
    sql`, `,
  );
  // The payments the creator confirmed on one deal; a disputed record never counts. The deal's id
  // is named in full so the subquery cannot read the payment's own `id`.
  const confirmedPaid = sql<string>`coalesce((select sum(dp.amount_paise) from direct_payments dp where dp.deal_id = "deals"."id" and dp.confirmed_at is not null and dp.disputed_at is null), 0)::text`;

  const rows = await db
    .select({
      id: deals.id,
      shortId: deals.shortId,
      title: deals.title,
      status: deals.status,
      kind: deals.kind,
      productReceivedAt: deals.productReceivedAt,
      creatorAmountPaise: deals.creatorAmountPaise,
      commissionPaidAt: deals.commissionPaidAt,
      advancePaidAt: deals.advancePaidAt,
      contentUploadedAt: deals.contentUploadedAt,
      approvedAt: deals.approvedAt,
      updatedAt: deals.updatedAt,
      brandUsername: brand.username,
      brandDeletedAt: brand.deletedAt,
      creatorUsername: creator.username,
      creatorDeletedAt: creator.deletedAt,
      confirmedPaid,
    })
    .from(deals)
    .innerJoin(brand, eq(brand.id, deals.brandId))
    .leftJoin(creator, eq(creator.id, deals.creatorId))
    .where(
      and(
        isNotNull(deals.commissionPaidAt),
        sql`${deals.status} in (${owedStatuses})`,
        notHiddenFromOwner,
        kindCondition(kind),
      ),
    );

  const ids = rows.map((r) => r.id);
  const revisionIds = rows.filter((r) => r.status === 'REVISION_REQUESTED').map((r) => r.id);

  const [records, openDisputes, revisions] = await Promise.all([
    ids.length === 0
      ? []
      : db
          .select({
            dealId: directPayments.dealId,
            stage: directPayments.stage,
            recordedAt: directPayments.recordedAt,
          })
          .from(directPayments)
          .where(
            and(
              inArray(directPayments.dealId, ids),
              isNull(directPayments.disputedAt),
              isNull(directPayments.confirmedAt),
            ),
          ),
    ids.length === 0
      ? []
      : db
          .select({ dealId: disputes.dealId, createdAt: disputes.createdAt })
          .from(disputes)
          .where(and(inArray(disputes.dealId, ids), eq(disputes.status, 'OPEN'))),
    revisionIds.length === 0
      ? []
      : db
          .select({ dealId: dealEvents.dealId, at: max(dealEvents.createdAt) })
          .from(dealEvents)
          .where(
            and(
              inArray(dealEvents.dealId, revisionIds),
              eq(dealEvents.toStatus, 'REVISION_REQUESTED'),
              sql`${dealEvents.fromStatus} <> ${dealEvents.toStatus}`,
            ),
          )
          .groupBy(dealEvents.dealId),
  ]);

  const advanceAt = new Map<string, Date>();
  const finalAt = new Map<string, Date>();
  for (const r of records)
    (r.stage === 'ADVANCE' ? advanceAt : finalAt).set(r.dealId, r.recordedAt);
  const disputeAt = new Map(openDisputes.map((d) => [d.dealId, d.createdAt]));
  const revisionAt = new Map(revisions.map((r) => [r.dealId, r.at]));

  const buckets = new Map<OwnerProgressGroupKey, Array<OwnerProgressDeal & { since: number }>>(
    OWNER_PROGRESS_GROUPS.map((g) => [g.key, []]),
  );
  for (const r of rows) {
    if (!r.commissionPaidAt) continue;
    // A barter deal with no money owes the creator nothing.
    if (r.kind !== 'PAID' && !r.creatorAmountPaise) continue;
    // So does an approved "return" deal whose money the creator has confirmed.
    if (
      r.kind !== 'PAID' &&
      owedPaise(r.creatorAmountPaise ?? 0, toSafeInteger(r.confirmedPaid)) === 0
    ) {
      continue;
    }
    const placed = classifyProgress({
      status: r.status,
      kind: r.kind,
      productReceivedAt: r.productReceivedAt,
      commissionPaidAt: r.commissionPaidAt,
      advancePaidAt: r.advancePaidAt,
      contentUploadedAt: r.contentUploadedAt,
      approvedAt: r.approvedAt,
      revisionRequestedAt: revisionAt.get(r.id) ?? r.updatedAt,
      unconfirmedAdvanceRecordedAt: advanceAt.get(r.id) ?? null,
      unconfirmedFinalRecordedAt: finalAt.get(r.id) ?? null,
      openDisputeAt: disputeAt.get(r.id) ?? null,
    });
    if (!placed) continue;
    buckets.get(placed.group)!.push({
      id: r.id,
      shortId: r.shortId,
      title: r.title,
      status: r.status,
      brandUsername: r.brandDeletedAt ? DELETED_USER_NAME : r.brandUsername,
      creatorUsername: r.creatorUsername
        ? r.creatorDeletedAt
          ? DELETED_USER_NAME
          : r.creatorUsername
        : null,
      owedPaise: owedPaise(r.creatorAmountPaise ?? 0, toSafeInteger(r.confirmedPaid)),
      daysInStage: daysSince(placed.since, now),
      since: placed.since.getTime(),
    });
  }

  return buckets;
}

function summarizeProgress(
  buckets: ProgressBuckets,
  kind: OwnerKindFilter,
): OwnerInProgressResponse {
  let totalCount = 0;
  let totalOwed = 0;
  const groups = OWNER_PROGRESS_GROUPS.map(({ key }) => {
    const all = buckets.get(key)!;
    const owed = all.reduce((sum, d) => sum + d.owedPaise, 0);
    totalCount += all.length;
    totalOwed += owed;
    // The longest waiting first; the id breaks a tie so the order is always the same.
    const shown = [...all]
      .sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1))
      .slice(0, OWNER_PROGRESS_DEALS_SHOWN)
      .map(({ since: _since, ...deal }) => deal);
    return { key, count: all.length, owedPaise: owed, deals: shown };
  });
  return { kind, groups, totalCount, totalOwedPaise: totalOwed };
}
