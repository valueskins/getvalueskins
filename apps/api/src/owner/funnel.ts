import {
  OWNER_CANCELLED_FROM,
  OWNER_FUNNEL_STAGES,
  averageToTenth,
  conversionPercent,
  type DealStatus,
  type OwnerCancelledFromKey,
  type OwnerDateRange,
  type OwnerFunnelResponse,
  type OwnerFunnelStageKey,
} from '@valueskins/shared';
import { and, gte, lt, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { deals } from '../db/schema/index.js';
import { notHiddenFromOwner } from './hidden.js';
import { ownerRangeInstants } from './range.js';
import { toSafeInteger } from './summary.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Milliseconds as hours, to one decimal place. A duration, never money. */
function tenthOfHours(ms: number): number {
  return Math.round((ms / HOUR_MS) * 10) / 10;
}

/** The middle value, or the mean of the two middle ones when there is an even number. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The deal status a deal enters at each funnel stage; drafted and applied have none. */
const STAGE_OF_STATUS: Partial<Record<DealStatus, OwnerFunnelStageKey>> = {
  OPEN: 'PUBLISHED',
  CONFIRMED: 'CONFIRMED',
  COMMISSION_PAID: 'FEE_PAID',
  ADVANCE_PAID: 'ADVANCE_CONFIRMED',
  PRODUCT_RECEIVED: 'FEE_PAID',
  CONTENT_UPLOADED: 'CONTENT_UPLOADED',
  REVISION_REQUESTED: 'CONTENT_UPLOADED',
  APPROVED: 'APPROVED',
  COMPLETED: 'COMPLETED',
};

/** The statuses whose history rows the funnel reads: one per stage that has a status of its own. */
type EventStatus =
  | 'OPEN'
  | 'CONFIRMED'
  | 'COMMISSION_PAID'
  | 'ADVANCE_PAID'
  | 'CONTENT_UPLOADED'
  | 'APPROVED'
  | 'COMPLETED';

const CANCELLED_FROM_KEYS: ReadonlySet<string> = new Set(
  OWNER_CANCELLED_FROM.map((c) => c.key).filter((k) => k !== 'UNKNOWN'),
);

/** What the funnel needs to know about one deal (SPEC 12a). */
export interface FunnelDealInput {
  status: DealStatus;
  createdAt: Date;
  revisionCount: number;
  applicationCount: number;
  firstApplicationAt: Date | null;
  /** The deal's own dates, used when the history has no row for the stage. */
  publishedAt: Date | null;
  confirmedAt: Date | null;
  commissionPaidAt: Date | null;
  advancePaidAt: Date | null;
  contentUploadedAt: Date | null;
  approvedAt: Date | null;
  completedAt: Date | null;
  /** The first time the history shows the deal entering each status. Same-status rows are left out. */
  eventAt: Partial<Record<EventStatus, Date>>;
  /** True when the history has a row to CANCELLED; `cancelledFrom` is the status it left. */
  cancelledEvent: boolean;
  cancelledFrom: DealStatus | null;
}

export interface FunnelDealResult {
  /** True for each stage the deal ever reached. */
  reached: Record<OwnerFunnelStageKey, boolean>;
  /** When the deal first reached each stage, when that is known. */
  at: Record<OwnerFunnelStageKey, Date | null>;
  cancelled: boolean;
  cancelledFrom: OwnerCancelledFromKey | null;
}

/**
 * Pure: the stages one deal reached. A stage is reached when the history has a row into it, or the
 * deal's own date for it is set, or the deal is in that status now, or it was cancelled from it.
 * A deal that reached a stage reached every stage before it, so the counts never rise from one
 * stage to the next. A deal sent back for a revision keeps every stage it reached.
 */
export function classifyFunnelDeal(input: FunnelDealInput): FunnelDealResult {
  const at: Record<OwnerFunnelStageKey, Date | null> = {
    DRAFTED: input.createdAt,
    PUBLISHED: input.eventAt.OPEN ?? input.publishedAt,
    APPLIED: input.firstApplicationAt,
    CONFIRMED: input.eventAt.CONFIRMED ?? input.confirmedAt,
    FEE_PAID: input.eventAt.COMMISSION_PAID ?? input.commissionPaidAt,
    ADVANCE_CONFIRMED: input.eventAt.ADVANCE_PAID ?? input.advancePaidAt,
    CONTENT_UPLOADED: input.eventAt.CONTENT_UPLOADED ?? input.contentUploadedAt,
    APPROVED: input.eventAt.APPROVED ?? input.approvedAt,
    COMPLETED: input.eventAt.COMPLETED ?? input.completedAt,
  };

  const cancelled = input.status === 'CANCELLED' || input.cancelledEvent;
  const reached = Object.fromEntries(
    OWNER_FUNNEL_STAGES.map(({ key }) => [key, at[key] !== null]),
  ) as Record<OwnerFunnelStageKey, boolean>;
  reached.DRAFTED = true;
  if (input.applicationCount > 0) reached.APPLIED = true;
  const current = STAGE_OF_STATUS[input.status];
  if (current) reached[current] = true;
  const leftFrom = input.cancelledFrom ? STAGE_OF_STATUS[input.cancelledFrom] : undefined;
  if (leftFrom) reached[leftFrom] = true;

  // Carry each stage back to the ones before it.
  for (let i = OWNER_FUNNEL_STAGES.length - 2; i >= 0; i -= 1) {
    if (reached[OWNER_FUNNEL_STAGES[i + 1]!.key]) reached[OWNER_FUNNEL_STAGES[i]!.key] = true;
  }

  let cancelledFrom: OwnerCancelledFromKey | null = null;
  if (cancelled) {
    cancelledFrom =
      input.cancelledFrom && CANCELLED_FROM_KEYS.has(input.cancelledFrom)
        ? (input.cancelledFrom as OwnerCancelledFromKey)
        : 'UNKNOWN';
  }
  return { reached, at, cancelled, cancelledFrom };
}

/** Pure: the funnel numbers for the deals of the range. */
export function summarizeFunnel(
  inputs: readonly FunnelDealInput[],
  range: OwnerDateRange | null,
): OwnerFunnelResponse {
  const results = inputs.map((input) => ({ input, result: classifyFunnelDeal(input) }));
  const counts = new Map<OwnerFunnelStageKey, number>(OWNER_FUNNEL_STAGES.map((s) => [s.key, 0]));
  const cancelledBy = new Map<OwnerCancelledFromKey, number>(
    OWNER_CANCELLED_FROM.map((c) => [c.key, 0]),
  );
  let cancelledTotal = 0;
  let applicationsOnPublished = 0;
  let revisionsOnUploaded = 0;
  const pairs = OWNER_FUNNEL_STAGES.slice(1).map((stage, i) => ({
    from: OWNER_FUNNEL_STAGES[i]!.key,
    to: stage.key,
    totalMs: 0,
    deals: 0,
    durationsMs: [] as number[],
  }));

  for (const { input, result } of results) {
    for (const { key } of OWNER_FUNNEL_STAGES) {
      if (result.reached[key]) counts.set(key, counts.get(key)! + 1);
    }
    if (result.cancelled && result.cancelledFrom) {
      cancelledTotal += 1;
      cancelledBy.set(result.cancelledFrom, cancelledBy.get(result.cancelledFrom)! + 1);
    }
    if (result.reached.PUBLISHED) applicationsOnPublished += input.applicationCount;
    if (result.reached.CONTENT_UPLOADED) revisionsOnUploaded += input.revisionCount;
    for (const pair of pairs) {
      const from = result.at[pair.from];
      const to = result.at[pair.to];
      if (!from || !to) continue;
      const ms = Math.max(0, to.getTime() - from.getTime());
      pair.totalMs += ms;
      pair.deals += 1;
      pair.durationsMs.push(ms);
    }
  }

  return {
    range: { from: range?.from ?? null, to: range?.to ?? null },
    stages: OWNER_FUNNEL_STAGES.map(({ key, label }, i) => ({
      key,
      label,
      count: counts.get(key)!,
      conversionPercent:
        i === 0
          ? null
          : conversionPercent(counts.get(key)!, counts.get(OWNER_FUNNEL_STAGES[i - 1]!.key)!),
    })),
    cancelled: {
      total: cancelledTotal,
      byStage: OWNER_CANCELLED_FROM.filter((c) => cancelledBy.get(c.key)! > 0).map((c) => ({
        key: c.key,
        label: c.label,
        count: cancelledBy.get(c.key)!,
      })),
    },
    averages: {
      applicationsPerPublishedDeal: averageToTenth(
        applicationsOnPublished,
        counts.get('PUBLISHED')!,
      ),
      revisionRequestsPerDeal: averageToTenth(revisionsOnUploaded, counts.get('CONTENT_UPLOADED')!),
      daysBetweenStages: pairs.map((p) => ({
        from: p.from,
        to: p.to,
        days: p.deals === 0 ? null : Math.round((p.totalMs / p.deals / DAY_MS) * 10) / 10,
        averageHours: p.deals === 0 ? null : tenthOfHours(p.totalMs / p.deals),
        medianHours: p.deals === 0 ? null : tenthOfHours(median(p.durationsMs)),
        deals: p.deals,
      })),
    },
  };
}

/** The first time the history shows a deal entering a status, as epoch milliseconds in text. */
const firstEntryMs = (status: EventStatus): SQL<string | null> =>
  sql`(select (extract(epoch from min(e.created_at)) * 1000)::bigint::text from deal_events e where e.deal_id = "deals"."id" and e.from_status <> e.to_status and e.to_status = ${status})`;

const toDate = (ms: string | null): Date | null => (ms === null ? null : new Date(Number(ms)));

/**
 * GET /api/owner/funnel?from=&to= (SPEC 12a): the deals created in the range, hidden deals left
 * out, and how far each got. Only history rows that change the status are read.
 */
export async function ownerFunnel(range: OwnerDateRange | null): Promise<OwnerFunnelResponse> {
  const instants = ownerRangeInstants(range);
  const conditions: SQL[] = [notHiddenFromOwner];
  if (instants)
    conditions.push(gte(deals.createdAt, instants.start), lt(deals.createdAt, instants.end));

  const rows = await db
    .select({
      status: deals.status,
      createdAt: deals.createdAt,
      revisionCount: deals.revisionCount,
      publishedAt: deals.publishedAt,
      confirmedAt: deals.confirmedAt,
      commissionPaidAt: deals.commissionPaidAt,
      advancePaidAt: deals.advancePaidAt,
      contentUploadedAt: deals.contentUploadedAt,
      approvedAt: deals.approvedAt,
      completedAt: deals.completedAt,
      applicationCount: sql<string>`(select count(*) from applications a where a.deal_id = "deals"."id")::text`,
      firstApplicationMs: sql<
        string | null
      >`(select (extract(epoch from min(a.created_at)) * 1000)::bigint::text from applications a where a.deal_id = "deals"."id")`,
      openMs: firstEntryMs('OPEN'),
      confirmedMs: firstEntryMs('CONFIRMED'),
      commissionPaidMs: firstEntryMs('COMMISSION_PAID'),
      advancePaidMs: firstEntryMs('ADVANCE_PAID'),
      contentUploadedMs: firstEntryMs('CONTENT_UPLOADED'),
      approvedMs: firstEntryMs('APPROVED'),
      completedMs: firstEntryMs('COMPLETED'),
      cancelledFrom: sql<
        string | null
      >`(select e.from_status::text from deal_events e where e.deal_id = "deals"."id" and e.from_status <> e.to_status and e.to_status = 'CANCELLED' order by e.created_at desc limit 1)`,
    })
    .from(deals)
    .where(and(...conditions));

  const inputs: FunnelDealInput[] = rows.map((r) => {
    const eventAt: FunnelDealInput['eventAt'] = {};
    const entries: Array<[EventStatus, string | null]> = [
      ['OPEN', r.openMs],
      ['CONFIRMED', r.confirmedMs],
      ['COMMISSION_PAID', r.commissionPaidMs],
      ['ADVANCE_PAID', r.advancePaidMs],
      ['CONTENT_UPLOADED', r.contentUploadedMs],
      ['APPROVED', r.approvedMs],
      ['COMPLETED', r.completedMs],
    ];
    for (const [status, ms] of entries) {
      const date = toDate(ms);
      if (date) eventAt[status] = date;
    }
    return {
      status: r.status,
      createdAt: r.createdAt,
      revisionCount: r.revisionCount,
      applicationCount: toSafeInteger(r.applicationCount),
      firstApplicationAt: toDate(r.firstApplicationMs),
      publishedAt: r.publishedAt,
      confirmedAt: r.confirmedAt,
      commissionPaidAt: r.commissionPaidAt,
      advancePaidAt: r.advancePaidAt,
      contentUploadedAt: r.contentUploadedAt,
      approvedAt: r.approvedAt,
      completedAt: r.completedAt,
      eventAt,
      cancelledEvent: r.cancelledFrom !== null,
      cancelledFrom: r.cancelledFrom as DealStatus | null,
    };
  });
  return summarizeFunnel(inputs, range);
}
