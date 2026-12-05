import {
  averagePaise,
  type OwnerDateRange,
  type OwnerSummaryMonth,
  type OwnerSummaryResponse,
} from '@valueskins/shared';
import { and, gte, isNotNull, lt, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { deals } from '../db/schema/index.js';
import { notHiddenFromOwner } from './hidden.js';
import { istMonthOf, monthsBetween, ownerRangeInstants } from './range.js';

/** A Postgres sum or count, sent as text so no float is ever involved, as a safe integer. */
function toSafeInteger(value: string | number | null): number {
  const n = Number(value ?? 0);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new Error('owner summary: a total is not a safe integer');
  }
  return n;
}

const MONTH_IST = sql<string>`to_char(${deals.commissionPaidAt} at time zone 'Asia/Kolkata', 'YYYY-MM')`;

const TOTALS = {
  paidDeals: sql<string>`count(*)::text`,
  totalDealValuePaise: sql<string>`coalesce(sum(${deals.budgetPaise}), 0)::text`,
  creatorsEarnedPaise: sql<string>`coalesce(sum(${deals.creatorAmountPaise}), 0)::text`,
  revenuePaise: sql<string>`coalesce(sum(${deals.commissionBasePaise}), 0)::text`,
  gstPaise: sql<string>`coalesce(sum(${deals.commissionGstPaise}), 0)::text`,
};

/**
 * GET /api/owner/summary (SPEC 12a). Every number counts the deals whose ValueSkins fee was paid
 * (`commission_paid_at`) inside the range, in any status (a deal cancelled after the fee was paid
 * keeps its fee), and leaves out the deals the owner hid. The months run from the range's first
 * month (all time: the first paid deal's month) to its last month, never past the current one.
 */
export async function ownerSummary(
  range: OwnerDateRange | null,
  now: Date,
): Promise<OwnerSummaryResponse> {
  const instants = ownerRangeInstants(range);
  const conditions: SQL[] = [isNotNull(deals.commissionPaidAt), notHiddenFromOwner];
  if (instants) {
    conditions.push(gte(deals.commissionPaidAt, instants.start));
    conditions.push(lt(deals.commissionPaidAt, instants.end));
  }
  const where = and(...conditions);

  const [totals] = await db
    .select({
      ...TOTALS,
      brandsPaidPaise: sql<string>`coalesce(sum(${deals.commissionTotalPaise}), 0)::text`,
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
        return {
          month,
          paidDeals: toSafeInteger(row?.paidDeals ?? 0),
          totalDealValuePaise: toSafeInteger(row?.totalDealValuePaise ?? 0),
          creatorsEarnedPaise: toSafeInteger(row?.creatorsEarnedPaise ?? 0),
          revenuePaise: toSafeInteger(row?.revenuePaise ?? 0),
          gstPaise: toSafeInteger(row?.gstPaise ?? 0),
        };
      })
    : [];

  return {
    range: { from: range?.from ?? null, to: range?.to ?? null },
    cards: {
      paidDeals,
      totalDealValuePaise,
      creatorsEarnedPaise: toSafeInteger(totals?.creatorsEarnedPaise ?? 0),
      revenuePaise: toSafeInteger(totals?.revenuePaise ?? 0),
      gstPaise: toSafeInteger(totals?.gstPaise ?? 0),
      brandsPaidPaise,
      averageBudgetPaise: averagePaise(totalDealValuePaise, paidDeals),
      averageFeePaise: averagePaise(brandsPaidPaise, paidDeals),
      cancelledAfterFeeCount: toSafeInteger(totals?.cancelledAfterFee ?? 0),
    },
    months,
  };
}
