import { computeBreakdown } from '@valueskins/shared';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { ownerHiddenDeals } from '../../src/db/schema/index.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { NOW, brandWithBilling, http, insertDeal } from '../helpers/deals.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
let app: Express;
let owner: string;

/** An instant written as India Standard Time wall-clock time. */
const ist = (wallClock: string) => new Date(`${wallClock}+05:30`);

/** The frozen money columns of a deal of `rupees` at a GST rate in basis points. */
function money(rupees: number, gstRateBps: number) {
  const b = computeBreakdown(rupees * 100, gstRateBps);
  return {
    budgetPaise: b.budgetPaise,
    commissionBasePaise: b.commissionBasePaise,
    commissionGstPaise: b.commissionGstPaise,
    commissionTotalPaise: b.commissionTotalPaise,
    creatorAmountPaise: b.creatorAmountPaise,
    advancePaise: b.advancePaise,
    finalPaise: b.finalPaise,
  };
}

const ZERO_MONTH = {
  paidDeals: 0,
  totalDealValuePaise: 0,
  creatorsEarnedPaise: 0,
  revenuePaise: 0,
  gstPaise: 0,
  razorpayFeesPaise: 0,
  netPaise: 0,
};

let ids: Record<
  'completed' | 'cancelled' | 'unpaid' | 'draft' | 'hidden' | 'lastYear' | 'monthStart',
  string
>;

/**
 * The clock is 9 October 2026, 10:00 India Standard Time. The fee is ₹750 plus GST on every deal.
 * - completed: ₹10,000 at 18% GST, fee paid 5 October.
 * - cancelled: ₹20,000 at 18% GST, fee paid 30 September 23:59:30, then cancelled by an admin.
 * - unpaid: open, the fee never paid. draft: never published.
 * - hidden: ₹3,333 at 18% GST, fee paid 2 October, hidden by the owner.
 * - lastYear: ₹5,000 at 0% GST, fee paid 15 December 2025.
 * - monthStart: ₹3,333 at 18% GST, fee paid 1 October 00:00:30 (still 30 September in UTC).
 */
async function seed() {
  const brand = await brandWithBilling();
  const id = brand.user.id;
  const completed = await insertDeal(id, 'COMPLETED', {
    ...money(10_000, 1800),
    commissionPaidAt: ist('2026-10-05T12:00:00'),
  });
  const cancelled = await insertDeal(id, 'CANCELLED', {
    ...money(20_000, 1800),
    commissionPaidAt: ist('2026-09-30T23:59:30'),
  });
  const unpaid = await insertDeal(id, 'OPEN', money(50_000, 1800));
  const draft = await insertDeal(id, 'DRAFT');
  const hidden = await insertDeal(id, 'COMPLETED', {
    ...money(3_333, 1800),
    commissionPaidAt: ist('2026-10-02T09:00:00'),
  });
  const lastYear = await insertDeal(id, 'COMPLETED', {
    ...money(5_000, 0),
    commissionPaidAt: ist('2025-12-15T18:00:00'),
  });
  const monthStart = await insertDeal(id, 'ADVANCE_PAID', {
    ...money(3_333, 1800),
    commissionPaidAt: ist('2026-10-01T00:00:30'),
  });
  await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
  ids = {
    completed: completed.id,
    cancelled: cancelled.id,
    unpaid: unpaid.id,
    draft: draft.id,
    hidden: hidden.id,
    lastYear: lastYear.id,
    monthStart: monthStart.id,
  };
}

const summary = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/summary${query}`, cookie ?? undefined);

beforeAll(resetDb);
beforeEach(async () => {
  await truncateAll();
  app = createApp(env, { now: () => NOW });
  owner = await ownerSessionCookie(env, NOW);
});
afterAll(closeDb);

describe('GET /api/owner/summary', () => {
  it('refuses a request without an owner session, an admin user session included', async () => {
    expect((await summary('', null)).status).toBe(401);
    const admin = await adminUser();
    expect((await summary('', admin.cookie)).status).toBe(401);
  });

  it('gives zeros and no months when no fee was ever paid', async () => {
    const res = await summary();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      range: { from: null, to: null },
      cards: {
        paidDeals: 0,
        totalDealValuePaise: 0,
        creatorsEarnedPaise: 0,
        revenuePaise: 0,
        gstPaise: 0,
        brandsPaidPaise: 0,
        averageBudgetPaise: 0,
        averageFeePaise: 0,
        cancelledAfterFeeCount: 0,
        razorpayFeesPaise: 0,
        netPaise: 0,
      },
      months: [],
    });
  });

  it('counts every paid deal for all time, the cancelled one included, and leaves out unpaid and hidden deals', async () => {
    await seed();
    const res = await summary();
    expect(res.status).toBe(200);
    // completed + cancelled + lastYear + monthStart.
    expect(res.body.cards).toEqual({
      paidDeals: 4,
      totalDealValuePaise: 1_000_000 + 2_000_000 + 500_000 + 333_300,
      creatorsEarnedPaise: 911_500 + 1_911_500 + 425_000 + 244_800,
      revenuePaise: 4 * 75_000,
      gstPaise: 3 * 13_500,
      brandsPaidPaise: 3 * 88_500 + 75_000,
      averageBudgetPaise: 958_325,
      averageFeePaise: 85_125,
      cancelledAfterFeeCount: 1,
      // No fee payment rows in this seed: Razorpay fees are covered in razorpay.test.ts.
      razorpayFeesPaise: 0,
      netPaise: 4 * 75_000,
    });
    // From the first paid month to the current month, with empty months as zeros.
    const months = res.body.months as { month: string }[];
    expect(months.map((m) => m.month)).toEqual([
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
    expect(months[0]).toEqual({
      month: '2025-12',
      paidDeals: 1,
      totalDealValuePaise: 500_000,
      creatorsEarnedPaise: 425_000,
      revenuePaise: 75_000,
      gstPaise: 0,
      razorpayFeesPaise: 0,
      netPaise: 75_000,
    });
    expect(months[1]).toEqual({ month: '2026-01', ...ZERO_MONTH });
    expect(months[9]).toEqual({
      month: '2026-09',
      paidDeals: 1,
      totalDealValuePaise: 2_000_000,
      creatorsEarnedPaise: 1_911_500,
      revenuePaise: 75_000,
      gstPaise: 13_500,
      razorpayFeesPaise: 0,
      netPaise: 75_000,
    });
    expect(months[10]).toEqual({
      month: '2026-10',
      paidDeals: 2,
      totalDealValuePaise: 1_000_000 + 333_300,
      creatorsEarnedPaise: 911_500 + 244_800,
      revenuePaise: 150_000,
      gstPaise: 27_000,
      razorpayFeesPaise: 0,
      netPaise: 150_000,
    });
  });

  it('keeps a fee paid in the last second of a month in that month, and one paid at 00:00:30 in the next', async () => {
    await seed();
    const september = await summary('?from=2026-09-01&to=2026-09-30');
    expect(september.body.range).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    expect(september.body.cards.paidDeals).toBe(1);
    expect(september.body.cards.totalDealValuePaise).toBe(2_000_000);
    expect(september.body.cards.cancelledAfterFeeCount).toBe(1);
    expect(september.body.months).toEqual([
      {
        month: '2026-09',
        paidDeals: 1,
        totalDealValuePaise: 2_000_000,
        creatorsEarnedPaise: 1_911_500,
        revenuePaise: 75_000,
        gstPaise: 13_500,
        razorpayFeesPaise: 0,
        netPaise: 75_000,
      },
    ]);

    const october = await summary('?from=2026-10-01&to=2026-10-31');
    expect(october.body.cards.paidDeals).toBe(2);
    expect(october.body.cards.cancelledAfterFeeCount).toBe(0);
    expect(october.body.cards.averageBudgetPaise).toBe(666_650);
    expect(october.body.cards.averageFeePaise).toBe(88_500);
    expect(october.body.months.map((m: { month: string }) => m.month)).toEqual(['2026-10']);

    const fromSecond = await summary('?from=2026-10-02&to=2026-10-31');
    expect(fromSecond.body.cards.paidDeals).toBe(1);
    expect(fromSecond.body.cards.totalDealValuePaise).toBe(1_000_000);
  });

  it('lists every month of a custom range, empty ones as zeros, and crosses the year end', async () => {
    await seed();
    const res = await summary('?from=2025-11-15&to=2026-01-31');
    expect(res.body.cards.paidDeals).toBe(1);
    expect(res.body.months).toEqual([
      { month: '2025-11', ...ZERO_MONTH },
      {
        month: '2025-12',
        paidDeals: 1,
        totalDealValuePaise: 500_000,
        creatorsEarnedPaise: 425_000,
        revenuePaise: 75_000,
        gstPaise: 0,
        razorpayFeesPaise: 0,
        netPaise: 75_000,
      },
      { month: '2026-01', ...ZERO_MONTH },
    ]);
  });

  it('stops the months at the current month, and gives none for a range wholly after it', async () => {
    await seed();
    const toYearEnd = await summary('?from=2026-09-01&to=2026-12-31');
    expect(toYearEnd.body.months.map((m: { month: string }) => m.month)).toEqual([
      '2026-09',
      '2026-10',
    ]);
    const future = await summary('?from=2026-12-01&to=2026-12-31');
    expect(future.body.cards.paidDeals).toBe(0);
    expect(future.body.months).toEqual([]);
  });

  it('takes a hidden deal out of every total and month, and puts it back when shown again', async () => {
    await seed();
    const before = await summary('?from=2026-10-01&to=2026-10-31');
    expect(before.body.cards.paidDeals).toBe(2);

    await http(app).send('post', `/api/owner/deals/${ids.hidden}/unhide`, owner);
    const shown = await summary('?from=2026-10-01&to=2026-10-31');
    expect(shown.body.cards.paidDeals).toBe(3);
    expect(shown.body.cards.totalDealValuePaise).toBe(1_000_000 + 333_300 + 333_300);
    expect(shown.body.months[0].paidDeals).toBe(3);

    await http(app).send('post', `/api/owner/deals/${ids.completed}/hide`, owner);
    await http(app).send('post', `/api/owner/deals/${ids.monthStart}/hide`, owner);
    await http(app).send('post', `/api/owner/deals/${ids.hidden}/hide`, owner);
    const allHidden = await summary('?from=2026-10-01&to=2026-10-31');
    expect(allHidden.body.cards).toMatchObject({
      paidDeals: 0,
      totalDealValuePaise: 0,
      creatorsEarnedPaise: 0,
      revenuePaise: 0,
      gstPaise: 0,
      brandsPaidPaise: 0,
      averageBudgetPaise: 0,
      averageFeePaise: 0,
    });
    expect(allHidden.body.months).toEqual([{ month: '2026-10', ...ZERO_MONTH }]);

    await http(app).send('post', `/api/owner/deals/${ids.cancelled}/hide`, owner);
    const allTime = await summary();
    expect(allTime.body.cards.paidDeals).toBe(1);
    expect(allTime.body.cards.cancelledAfterFeeCount).toBe(0);
    expect(allTime.body.months[0].month).toBe('2025-12');
  });

  it('refuses a bad range with 400', async () => {
    for (const query of [
      '?from=2026-10-01',
      '?to=2026-10-31',
      '?from=2026-10-31&to=2026-10-01',
      '?from=2026-02-31&to=2026-03-01',
      '?from=01-10-2026&to=31-10-2026',
      '?from=2026-10-01&to=2026-10-31&extra=1',
    ]) {
      const res = await summary(query);
      expect(res.status, query).toBe(400);
    }
  });
});
