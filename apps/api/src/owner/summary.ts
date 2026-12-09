import {
  averagePaise,
  netAfterFeesPaise,
  type OwnerDateRange,
  type OwnerKindFilter,
  type OwnerSummaryMonth,
  type OwnerSummaryResponse,
} from '@valueskins/shared';
import { and, eq, gte, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { deals, payments } from '../db/schema/index.js';
import { notHiddenFromOwner } from './hidden.js';
import { kindCondition } from './kind.js';
import { istMonthOf, monthsBetween, ownerRangeInstants } from './range.js';
import { MAX_LIVE_FEES, UNAVAILABLE, type OwnerRazorpay } from './razorpayData.js';

/** A Postgres sum or count, sent as text so no float is ever involved, as a safe integer. */
export function toSafeInteger(value: string | number | null): number {
  const n = Number(value ?? 0);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error('owner summary: a total is not a safe integer');
  }
  return n;
}

export const MONTH_IST = sql<string>`to_char(${deals.commissionPaidAt} at time zone 'Asia/Kolkata', 'YYYY-MM')`;

export const TOTALS = {
  paidDeals: sql<string>`count(*)::text`,
  totalDealValuePaise: sql<string>`coalesce(sum(${deals.budgetPaise}), 0)::text`,
  creatorsEarnedPaise: sql<string>`coalesce(sum(${deals.creatorAmountPaise}), 0)::text`,
  revenuePaise: sql<string>`coalesce(sum(${deals.commissionBasePaise}), 0)::text`,
  gstPaise: sql<string>`coalesce(sum(${deals.commissionGstPaise}), 0)::text`,
  // Normal (PAID) deals alone, for the take rate of normal deals (SPEC 12a).
  paidKindRevenuePaise: sql<string>`coalesce(sum(${deals.commissionBasePaise}) filter (where ${deals.kind} = 'PAID'), 0)::text`,
  paidKindValuePaise: sql<string>`coalesce(sum(${deals.budgetPaise}) filter (where ${deals.kind} = 'PAID'), 0)::text`,
};

/** The deals of a query counted by kind. */
export const KIND_COUNTS = {
  paidKind: sql<string>`(count(*) filter (where ${deals.kind} = 'PAID'))::text`,
  locationKind: sql<string>`(count(*) filter (where ${deals.kind} = 'BARTER_LOCATION'))::text`,
  productsKind: sql<string>`(count(*) filter (where ${deals.kind} = 'BARTER_PRODUCTS'))::text`,
};

export function dealsByKindOf(
  row:
    | {
        paidKind?: string | null;
        locationKind?: string | null;
        productsKind?: string | null;
      }
    | undefined,
) {
  return {
    PAID: toSafeInteger(row?.paidKind ?? 0),
    BARTER_LOCATION: toSafeInteger(row?.locationKind ?? 0),
    BARTER_PRODUCTS: toSafeInteger(row?.productsKind ?? 0),
  };
}

/** The money cards and the months: the part of the summary that has no previous period or series. */
export type OwnerSummaryBase = Pick<OwnerSummaryResponse, 'range' | 'cards' | 'months'> & {
  /** Normal (PAID) deals alone, for the take rate of normal deals. Not part of the response. */
  paidOnly: { revenuePaise: number; totalDealValuePaise: number };
};

/**
 * The cards and the months of GET /api/owner/summary (SPEC 12a); `ownerSummaryWithTrends` adds the
 * previous period and the series. Every number counts the deals whose ValueSkins fee was paid
 * (`commission_paid_at`) inside the range, in any status (a deal cancelled after the fee was paid
 * keeps its fee), and leaves out the deals the owner hid, and the deals of a kind other than the
 * deal type filter's (`ALL` leaves none out). The months run from the range's first
 * month (all time: the first paid deal's month) to its last month, never past the current one.
 */
export async function ownerSummary(
  range: OwnerDateRange | null,
  now: Date,
  razorpay: OwnerRazorpay,
  kind: OwnerKindFilter = 'ALL',
): Promise<OwnerSummaryBase> {
  const instants = ownerRangeInstants(range);
  const conditions: SQL[] = [isNotNull(deals.commissionPaidAt), notHiddenFromOwner];
  const ofKind = kindCondition(kind);
  if (ofKind) conditions.push(ofKind);
  if (instants) {
    conditions.push(gte(deals.commissionPaidAt, instants.start));
    conditions.push(lt(deals.commissionPaidAt, instants.end));
  }
  const where = and(...conditions);

  const [totals] = await db
    .select({
      ...TOTALS,
      brandsPaidPaise: sql<string>`coalesce(sum(${deals.commissionTotalPaise}), 0)::text`,
      ...KIND_COUNTS,
      cancelledAfterFee: sql<string>`(count(*) filter (where ${deals.status} = 'CANCELLED'))::text`,
      firstPaidAt: sql<Date | null>`min(${deals.commissionPaidAt})`,
    })
    .from(deals)
    .where(where);

  const monthRows = await db
    .select({ month: MONTH_IST, ...TOTALS })
    .from(deals)
    .where(where)
    .groupBy(MONTH_IST);

  const feesByMonth = await razorpayFeesByMonth(where, razorpay);

  const paidDeals = toSafeInteger(totals?.paidDeals ?? 0);
  const totalDealValuePaise = toSafeInteger(totals?.totalDealValuePaise ?? 0);
  const brandsPaidPaise = toSafeInteger(totals?.brandsPaidPaise ?? 0);

  const byMonth = new Map(monthRows.map((row) => [row.month, row]));
  const currentMonth = istMonthOf(now);
  const firstPaidAt = totals?.firstPaidAt ? new Date(totals.firstPaidAt) : null;
  const firstMonth = range ? range.from.slice(0, 7) : firstPaidAt ? istMonthOf(firstPaidAt) : null;
  const rangeLastMonth = range ? range.to.slice(0, 7) : currentMonth;
  const lastMonth = rangeLastMonth < currentMonth ? rangeLastMonth : currentMonth;

  const months: OwnerSummaryMonth[] = firstMonth
    ? monthsBetween(firstMonth, lastMonth).map((month) => {
        const row = byMonth.get(month);
        const revenuePaise = toSafeInteger(row?.revenuePaise ?? 0);
        const feesPaise = feesByMonth ? (feesByMonth.get(month) ?? 0) : null;
        return {
          month,
          paidDeals: toSafeInteger(row?.paidDeals ?? 0),
          totalDealValuePaise: toSafeInteger(row?.totalDealValuePaise ?? 0),
          creatorsEarnedPaise: toSafeInteger(row?.creatorsEarnedPaise ?? 0),
          revenuePaise,
          gstPaise: toSafeInteger(row?.gstPaise ?? 0),
          razorpayFeesPaise: feesPaise,
          netPaise: feesPaise === null ? null : netAfterFeesPaise(revenuePaise, feesPaise),
        };
      })
    : [];

  const revenuePaise = toSafeInteger(totals?.revenuePaise ?? 0);
  const feesPaise = feesByMonth ? sumOf(feesByMonth.values()) : null;

  return {
    range: { from: range?.from ?? null, to: range?.to ?? null },
    cards: {
      paidDeals,
      dealsByKind: dealsByKindOf(totals),
      totalDealValuePaise,
      creatorsEarnedPaise: toSafeInteger(totals?.creatorsEarnedPaise ?? 0),
      revenuePaise,
      gstPaise: toSafeInteger(totals?.gstPaise ?? 0),
      brandsPaidPaise,
      averageBudgetPaise: averagePaise(totalDealValuePaise, paidDeals),
      averageFeePaise: averagePaise(brandsPaidPaise, paidDeals),
      cancelledAfterFeeCount: toSafeInteger(totals?.cancelledAfterFee ?? 0),
      razorpayFeesPaise: feesPaise,
      netPaise: feesPaise === null ? null : netAfterFeesPaise(revenuePaise, feesPaise),
    },
    months,
    paidOnly: {
      revenuePaise: toSafeInteger(totals?.paidKindRevenuePaise ?? 0),
      totalDealValuePaise: toSafeInteger(totals?.paidKindValuePaise ?? 0),
    },
  };
}

function sumOf(values: Iterable<number>): number {
  let total = 0;
  for (const v of values) total += v;
  if (!Number.isSafeInteger(total)) throw new Error('owner summary: a total is not a safe integer');
  return total;
}

/**
 * Razorpay's fees (SPEC 12a) on the same deals as the revenue, by India Standard Time month: each
 * deal's one captured ValueSkins fee payment, with the `fee` saved at capture (it includes Razorpay's
 * GST, so `tax` is never added). A payment without a valid saved fee is asked of Razorpay, at most
 * `MAX_LIVE_FEES` of them. Null when any of those could not be loaded, or there are more, so a
 * total never leaves a fee out.
 */
async function razorpayFeesByMonth(
  where: SQL | undefined,
  razorpay: OwnerRazorpay,
): Promise<Map<string, number> | null> {
  return razorpayFeesBy(MONTH_IST, where, razorpay);
}

/** The same fees grouped by any key (a day, a week or a month), under the same rules. */
export async function razorpayFeesBy(
  key: SQL<string>,
  where: SQL | undefined,
  razorpay: OwnerRazorpay,
): Promise<Map<string, number> | null> {
  const capturedFee = and(
    eq(payments.dealId, deals.id),
    eq(payments.type, 'COMMISSION'),
    eq(payments.status, 'CAPTURED'),
  );
  const saved = await db
    .select({
      month: key,
      feesPaise: sql<string>`coalesce(sum(${payments.razorpayFeePaise}), 0)::text`,
    })
    .from(deals)
    .innerJoin(payments, capturedFee)
    .where(and(where, isNotNull(payments.razorpayFeePaise), sql`${payments.razorpayFeePaise} >= 0`))
    .groupBy(key);
  const missing = await db
    .select({ month: key, paymentId: payments.razorpayPaymentId })
    .from(deals)
    .innerJoin(payments, capturedFee)
    .where(
      and(where, or(isNull(payments.razorpayFeePaise), sql`${payments.razorpayFeePaise} < 0`)),
    );

  const byMonth = new Map(saved.map((row) => [row.month, toSafeInteger(row.feesPaise)]));
  if (missing.length === 0) return byMonth;
  if (missing.length > MAX_LIVE_FEES) return null;
  // A captured payment always has its Razorpay id; one without cannot be asked about.
  if (missing.some((row) => !row.paymentId)) return null;
  const live = await razorpay.paymentFees(missing.map((row) => row.paymentId!));
  if (live === UNAVAILABLE) return null;
  for (const row of missing) {
    byMonth.set(row.month, (byMonth.get(row.month) ?? 0) + live.get(row.paymentId!)!);
  }
  return byMonth;
}
