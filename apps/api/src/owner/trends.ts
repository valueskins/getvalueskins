import {
  netAfterFeesPaise,
  ownerBucketKeys,
  ownerPreviousRange,
  ownerRangeDays,
  ownerSeriesBucket,
  percentToTenth,
  todayIST,
  type OwnerDateRange,
  type OwnerKindFilter,
  type OwnerPeriodNumbers,
  type OwnerSeriesBucket,
  type OwnerSeriesPoint,
  type OwnerSummaryResponse,
} from '@valueskins/shared';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { and, gte, isNotNull, lt, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { deals } from '../db/schema/index.js';
import { notHiddenFromOwner } from './hidden.js';
import { kindCondition } from './kind.js';
import { ownerRangeInstants } from './range.js';
import { UNAVAILABLE, type OwnerRazorpay } from './razorpayData.js';
import {
  KIND_COUNTS,
  TOTALS,
  dealsByKindOf,
  ownerSummary,
  razorpayFeesBy,
  toSafeInteger,
} from './summary.js';

/**
 * For one request: the fees Razorpay has answered are kept, and once an answer failed, no further
 * payment is asked about, so the summary's several fee totals cost one failed attempt, not one each.
 */
function oncePerRequest(razorpay: OwnerRazorpay): OwnerRazorpay {
  const known = new Map<string, number>();
  let failed = false;
  return {
    ...razorpay,
    async paymentFees(ids: string[]) {
      const unknown = ids.filter((id) => !known.has(id));
      if (unknown.length > 0) {
        if (failed) return UNAVAILABLE;
        const live = await razorpay.paymentFees(unknown);
        if (live === UNAVAILABLE) {
          failed = true;
          return UNAVAILABLE;
        }
        for (const [id, fee] of live) known.set(id, fee);
      }
      return new Map(ids.map((id) => [id, known.get(id)!]));
    },
  };
}

/** A timestamp column's India Standard Time day, Monday of its week, or month, as text. */
export function bucketOf(column: PgColumn, bucket: OwnerSeriesBucket): SQL<string> {
  const local = sql`(${column}) at time zone 'Asia/Kolkata'`;
  if (bucket === 'day') return sql<string>`to_char(${local}, 'YYYY-MM-DD')`;
  if (bucket === 'week') return sql<string>`to_char(date_trunc('week', ${local}), 'YYYY-MM-DD')`;
  return sql<string>`to_char(${local}, 'YYYY-MM')`;
}

function paidWhere(range: OwnerDateRange | null, kind: OwnerKindFilter): SQL | undefined {
  const instants = ownerRangeInstants(range);
  const conditions: SQL[] = [isNotNull(deals.commissionPaidAt), notHiddenFromOwner];
  const ofKind = kindCondition(kind);
  if (ofKind) conditions.push(ofKind);
  if (instants) {
    conditions.push(gte(deals.commissionPaidAt, instants.start));
    conditions.push(lt(deals.commissionPaidAt, instants.end));
  }
  return and(...conditions);
}

function publishedWhere(range: OwnerDateRange | null, kind: OwnerKindFilter): SQL | undefined {
  const instants = ownerRangeInstants(range);
  const conditions: SQL[] = [isNotNull(deals.publishedAt), notHiddenFromOwner];
  const ofKind = kindCondition(kind);
  if (ofKind) conditions.push(ofKind);
  if (instants) {
    conditions.push(gte(deals.publishedAt, instants.start));
    conditions.push(lt(deals.publishedAt, instants.end));
  }
  return and(...conditions);
}

const PUBLISHED_COUNTS = {
  published: sql<string>`count(*)::text`,
  completed: sql<string>`(count(*) filter (where ${deals.status} = 'COMPLETED'))::text`,
};

/** Of the deals published in the range, the share that reached Completed (SPEC 12a). */
async function completionRate(
  range: OwnerDateRange | null,
  kind: OwnerKindFilter,
): Promise<number | null> {
  const [row] = await db.select(PUBLISHED_COUNTS).from(deals).where(publishedWhere(range, kind));
  return percentToTenth(toSafeInteger(row?.completed ?? 0), toSafeInteger(row?.published ?? 0));
}

/** The headline numbers of a period that is not the current range (the previous one). */
async function periodNumbers(
  range: OwnerDateRange,
  kind: OwnerKindFilter,
  razorpay: OwnerRazorpay,
): Promise<OwnerPeriodNumbers> {
  const where = paidWhere(range, kind);
  const [totals] = await db
    .select({ ...TOTALS, ...KIND_COUNTS })
    .from(deals)
    .where(where);
  const revenue = toSafeInteger(totals?.revenuePaise ?? 0);
  const value = toSafeInteger(totals?.totalDealValuePaise ?? 0);
  const fees = await razorpayFeesBy(bucketOf(deals.commissionPaidAt, 'month'), where, razorpay);
  const feesTotal = fees ? [...fees.values()].reduce((a, b) => a + b, 0) : null;
  return {
    netRevenuePaise: feesTotal === null ? null : netAfterFeesPaise(revenue, feesTotal),
    revenuePaise: revenue,
    gstPaise: toSafeInteger(totals?.gstPaise ?? 0),
    razorpayFeesPaise: feesTotal,
    totalDealValuePaise: value,
    paidDeals: toSafeInteger(totals?.paidDeals ?? 0),
    dealsByKind: dealsByKindOf(totals),
    takeRatePercent: percentToTenth(
      toSafeInteger(totals?.paidKindRevenuePaise ?? 0),
      toSafeInteger(totals?.paidKindValuePaise ?? 0),
    ),
    takeRateAllPercent: percentToTenth(revenue, value),
    completionRatePercent: await completionRate(range, kind),
  };
}

/**
 * The range the series covers. A given range is used as it is. All time runs from the first day
 * with a paid fee or a published deal to today, so the series has no leading empty stretch.
 */
async function seriesRange(
  range: OwnerDateRange | null,
  kind: OwnerKindFilter,
  now: Date,
): Promise<OwnerDateRange | null> {
  if (range) return range;
  const [paid] = await db
    .select({ first: sql<Date | null>`min(${deals.commissionPaidAt})` })
    .from(deals)
    .where(and(isNotNull(deals.commissionPaidAt), notHiddenFromOwner, kindCondition(kind)));
  const [published] = await db
    .select({ first: sql<Date | null>`min(${deals.publishedAt})` })
    .from(deals)
    .where(and(isNotNull(deals.publishedAt), notHiddenFromOwner, kindCondition(kind)));
  const firsts = [paid?.first, published?.first]
    .filter((d): d is Date => d !== null && d !== undefined)
    .map((d) => todayIST(new Date(d)))
    .sort();
  if (firsts.length === 0) return null;
  return { from: firsts[0]!, to: todayIST(now) };
}

/** The numbers over the range, one point per day, week or month, with empty ones as 0. */
async function series(
  range: OwnerDateRange | null,
  kind: OwnerKindFilter,
  now: Date,
  razorpay: OwnerRazorpay,
): Promise<OwnerSummaryResponse['series']> {
  const span = await seriesRange(range, kind, now);
  if (!span) return { bucket: 'month', points: [] };
  const bucket = ownerSeriesBucket(ownerRangeDays(span));
  const paidKey = bucketOf(deals.commissionPaidAt, bucket);
  const publishedKey = bucketOf(deals.publishedAt, bucket);
  const where = paidWhere(span, kind);

  const [paidRows, publishedRows, fees] = await Promise.all([
    db
      .select({ key: paidKey, ...TOTALS })
      .from(deals)
      .where(where)
      .groupBy(paidKey),
    db
      .select({ key: publishedKey, ...PUBLISHED_COUNTS })
      .from(deals)
      .where(publishedWhere(span, kind))
      .groupBy(publishedKey),
    razorpayFeesBy(paidKey, where, razorpay),
  ]);
  const paid = new Map(paidRows.map((r) => [r.key, r]));
  const published = new Map(publishedRows.map((r) => [r.key, r]));

  const points: OwnerSeriesPoint[] = ownerBucketKeys(span, bucket).map((start) => {
    const p = paid.get(start);
    const q = published.get(start);
    const revenue = toSafeInteger(p?.revenuePaise ?? 0);
    const value = toSafeInteger(p?.totalDealValuePaise ?? 0);
    return {
      start,
      paidDeals: toSafeInteger(p?.paidDeals ?? 0),
      totalDealValuePaise: value,
      revenuePaise: revenue,
      gstPaise: toSafeInteger(p?.gstPaise ?? 0),
      creatorsEarnedPaise: toSafeInteger(p?.creatorsEarnedPaise ?? 0),
      netRevenuePaise: fees ? netAfterFeesPaise(revenue, fees.get(start) ?? 0) : null,
      takeRatePercent: percentToTenth(
        toSafeInteger(p?.paidKindRevenuePaise ?? 0),
        toSafeInteger(p?.paidKindValuePaise ?? 0),
      ),
      takeRateAllPercent: percentToTenth(revenue, value),
      completionRatePercent: percentToTenth(
        toSafeInteger(q?.completed ?? 0),
        toSafeInteger(q?.published ?? 0),
      ),
    };
  });
  return { bucket, points };
}

/**
 * GET /api/owner/summary (SPEC 12a): the cards and the months, plus the headline numbers for the
 * range and for the period before it, and a series for the sparklines and charts. All time has no
 * previous period. Every number is for the deal type filter's deals.
 */
export async function ownerSummaryWithTrends(
  range: OwnerDateRange | null,
  now: Date,
  razorpay: OwnerRazorpay,
  kind: OwnerKindFilter = 'ALL',
): Promise<OwnerSummaryResponse> {
  const asked = oncePerRequest(razorpay);
  const { paidOnly, ...base } = await ownerSummary(range, now, asked, kind);
  const previousRange = ownerPreviousRange(range);
  const { cards } = base;
  // One after the other, so a failed Razorpay answer is known before the next total asks again.
  const trend = await series(range, kind, now, asked);
  const previous = previousRange ? await periodNumbers(previousRange, kind, asked) : null;
  const completion = await completionRate(range, kind);
  return {
    kind,
    ...base,
    previousRange,
    current: {
      netRevenuePaise: cards.netPaise,
      revenuePaise: cards.revenuePaise,
      gstPaise: cards.gstPaise,
      razorpayFeesPaise: cards.razorpayFeesPaise,
      totalDealValuePaise: cards.totalDealValuePaise,
      paidDeals: cards.paidDeals,
      dealsByKind: cards.dealsByKind,
      takeRatePercent: percentToTenth(paidOnly.revenuePaise, paidOnly.totalDealValuePaise),
      takeRateAllPercent: percentToTenth(cards.revenuePaise, cards.totalDealValuePaise),
      completionRatePercent: completion,
    },
    previous,
    series: trend,
  };
}
