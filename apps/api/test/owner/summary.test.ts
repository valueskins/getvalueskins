import { computeBreakdown } from '@valueskins/shared';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { ownerHiddenDeals } from '../../src/db/schema/index.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { insertBarterDeal, NOW, brandWithBilling, http, insertDeal } from '../helpers/deals.js';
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
      kind: 'ALL',
      range: { from: null, to: null },
      cards: {
        paidDeals: 0,
        dealsByKind: { PAID: 0, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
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
      previousRange: null,
      current: {
        netRevenuePaise: 0,
        revenuePaise: 0,
        gstPaise: 0,
        razorpayFeesPaise: 0,
        totalDealValuePaise: 0,
        paidDeals: 0,
        dealsByKind: { PAID: 0, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
        takeRatePercent: null,
        takeRateAllPercent: null,
        completionRatePercent: null,
      },
      previous: null,
      series: { bucket: 'month', points: [] },
    });
  });

  it('counts barter deals by kind, and never the retail price of the products as money', async () => {
    const brand = await brandWithBilling();
    const paidAt = { commissionPaidAt: ist('2026-10-05T12:00:00') };
    const products = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', 'COMPLETED', 500, {
      ...paidAt,
      productValuePaise: 987_600,
    });
    await insertBarterDeal(brand.user.id, 'BARTER_LOCATION', 'COMPLETED', 0, paidAt);

    const res = await summary();
    expect(res.body.cards).toMatchObject({
      paidDeals: 2,
      dealsByKind: { PAID: 0, BARTER_LOCATION: 1, BARTER_PRODUCTS: 1 },
      // Each budget is the ₹750 fee plus the money; only the money is a creator payout.
      totalDealValuePaise: 75_000 + 50_000 + 75_000,
      creatorsEarnedPaise: 50_000,
      revenuePaise: 150_000,
    });
    expect(JSON.stringify(res.body)).not.toContain('987600');
    const detail = await http(app).get(`/api/owner/deals/${products.id}`, owner);
    expect(detail.body.deal.kind).toBe('BARTER_PRODUCTS');
    // The retail price is information only: it is in the one field that says so, and nowhere else.
    expect(detail.body.productValueInformation).toEqual({
      retailPricePaise: 987_600,
      informationOnly: true,
    });
    const rest = { ...detail.body, productValueInformation: null };
    expect(JSON.stringify(rest)).not.toContain('987600');
  });

  it('counts every paid deal for all time, the cancelled one included, and leaves out unpaid and hidden deals', async () => {
    await seed();
    const res = await summary();
    expect(res.status).toBe(200);
    // completed + cancelled + lastYear + monthStart.
    expect(res.body.cards).toEqual({
      paidDeals: 4,
      dealsByKind: { PAID: 4, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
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

type Point = {
  start: string;
  paidDeals: number;
  totalDealValuePaise: number;
  revenuePaise: number;
  gstPaise: number;
  creatorsEarnedPaise: number;
  netRevenuePaise: number | null;
  takeRatePercent: number | null;
  completionRatePercent: number | null;
};

/**
 * The clock is 9 October 2026. Every fee is ₹750 plus 18% GST; `published` is the publish date.
 * - a: ₹10,000, completed, published 3 Oct, fee paid 5 Oct.
 * - b: ₹3,333, advance paid, published 28 Sep, fee paid 1 Oct 00:00:30.
 * - f: ₹50,000, open, published 6 Oct, fee never paid.
 * - c: ₹20,000, cancelled after the fee, published 2 Sep, fee paid 5 Sep.
 * - d: ₹5,000, completed, published 4 Sep, fee paid 9 Sep 23:59:00.
 * - e: ₹3,333, completed, published 3 Sep, fee paid 3 Sep, hidden by the owner.
 * - a draft that was never published.
 */
async function seedTrends() {
  const brand = await brandWithBilling();
  const id = brand.user.id;
  const deal = (status: Parameters<typeof insertDeal>[1], rupees: number, over: object) =>
    insertDeal(id, status, { ...money(rupees, 1800), ...over });
  await deal('COMPLETED', 10_000, {
    publishedAt: ist('2026-10-03T10:00:00'),
    commissionPaidAt: ist('2026-10-05T12:00:00'),
  });
  await deal('ADVANCE_PAID', 3_333, {
    publishedAt: ist('2026-09-28T10:00:00'),
    commissionPaidAt: ist('2026-10-01T00:00:30'),
  });
  await deal('OPEN', 50_000, { publishedAt: ist('2026-10-06T10:00:00') });
  await deal('CANCELLED', 20_000, {
    publishedAt: ist('2026-09-02T10:00:00'),
    commissionPaidAt: ist('2026-09-05T10:00:00'),
  });
  await deal('COMPLETED', 5_000, {
    publishedAt: ist('2026-09-04T10:00:00'),
    commissionPaidAt: ist('2026-09-09T23:59:00'),
  });
  const hidden = await deal('COMPLETED', 3_333, {
    publishedAt: ist('2026-09-03T10:00:00'),
    commissionPaidAt: ist('2026-09-03T10:00:00'),
  });
  await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
  await insertDeal(id, 'DRAFT');
}

describe('GET /api/owner/summary: the previous period, the new numbers and the series', () => {
  it('gives every headline number for this month and for the same days of last month', async () => {
    await seedTrends();
    const res = await summary('?from=2026-10-01&to=2026-10-09');
    expect(res.status).toBe(200);
    expect(res.body.previousRange).toEqual({ from: '2026-09-01', to: '2026-09-09' });
    // a and b were paid in the range: revenue 2 x 75,000, deal value 1,000,000 + 333,300.
    expect(res.body.current).toEqual({
      netRevenuePaise: 150_000,
      revenuePaise: 150_000,
      gstPaise: 27_000,
      razorpayFeesPaise: 0,
      totalDealValuePaise: 1_333_300,
      paidDeals: 2,
      dealsByKind: { PAID: 2, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
      takeRatePercent: 11.3,
      takeRateAllPercent: 11.3,
      // Published in the range: a and f. Only a reached Completed. b was published in September.
      completionRatePercent: 50,
    });
    // c (cancelled, its fee kept) and d were paid 1 to 9 September; the hidden e is left out.
    expect(res.body.previous).toEqual({
      netRevenuePaise: 150_000,
      revenuePaise: 150_000,
      gstPaise: 27_000,
      razorpayFeesPaise: 0,
      totalDealValuePaise: 2_500_000,
      paidDeals: 2,
      dealsByKind: { PAID: 2, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
      takeRatePercent: 6,
      takeRateAllPercent: 6,
      // Published 1 to 9 September: c and d (e is hidden). Only d reached Completed.
      completionRatePercent: 50,
    });
  });

  it('keeps the cards and months it always had', async () => {
    await seedTrends();
    const res = await summary('?from=2026-10-01&to=2026-10-09');
    expect(res.body.cards).toMatchObject({ paidDeals: 2, revenuePaise: 150_000 });
    expect(res.body.months).toHaveLength(1);
  });

  it('compares a whole month with the whole month before', async () => {
    await seedTrends();
    const res = await summary('?from=2026-09-01&to=2026-09-30');
    expect(res.body.previousRange).toEqual({ from: '2026-08-01', to: '2026-08-31' });
    // c and d; b was paid on 1 October (India Standard Time), so it is not here.
    expect(res.body.current.paidDeals).toBe(2);
    expect(res.body.previous).toEqual({
      netRevenuePaise: 0,
      revenuePaise: 0,
      gstPaise: 0,
      razorpayFeesPaise: 0,
      totalDealValuePaise: 0,
      paidDeals: 0,
      dealsByKind: { PAID: 0, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
      takeRatePercent: null,
      takeRateAllPercent: null,
      completionRatePercent: null,
    });
  });

  it('compares any other range with the equal-length period before it', async () => {
    await seedTrends();
    const res = await summary('?from=2026-10-01&to=2026-10-10');
    expect(res.body.previousRange).toEqual({ from: '2026-09-01', to: '2026-09-10' });
    const odd = await summary('?from=2026-09-05&to=2026-09-14');
    expect(odd.body.previousRange).toEqual({ from: '2026-08-26', to: '2026-09-04' });
  });

  it('has no previous period for all time, and a take rate and completion rate for it', async () => {
    await seedTrends();
    const res = await summary();
    expect(res.body.previousRange).toBeNull();
    expect(res.body.previous).toBeNull();
    // a, b, c, d paid: 1,000,000 + 333,300 + 2,000,000 + 500,000.
    expect(res.body.current).toMatchObject({
      paidDeals: 4,
      totalDealValuePaise: 3_833_300,
      netRevenuePaise: 300_000,
      takeRatePercent: 7.8,
      // Published: a, b, f, c, d (the draft and the hidden deal are left out). Completed: a, d.
      completionRatePercent: 40,
    });
  });

  it('gives a null take rate and completion rate when there is nothing to divide by', async () => {
    const res = await summary('?from=2026-10-01&to=2026-10-09');
    expect(res.body.current).toMatchObject({ takeRatePercent: null, completionRatePercent: null });
    expect(res.body.previous).toMatchObject({ takeRatePercent: null, completionRatePercent: null });
  });

  it('draws one point a day up to 90 days, with empty days as 0', async () => {
    await seedTrends();
    const res = await summary('?from=2026-10-01&to=2026-10-09');
    const { bucket, points } = res.body.series as { bucket: string; points: Point[] };
    expect(bucket).toBe('day');
    expect(points.map((p) => p.start)).toEqual(
      Array.from({ length: 9 }, (_, i) => `2026-10-0${i + 1}`),
    );
    const at = (day: string) => points.find((p) => p.start === day)!;
    // 1 October 00:00:30 India Standard Time is 30 September in UTC, and still counts here.
    expect(at('2026-10-01')).toEqual({
      start: '2026-10-01',
      paidDeals: 1,
      totalDealValuePaise: 333_300,
      revenuePaise: 75_000,
      gstPaise: 13_500,
      creatorsEarnedPaise: 244_800,
      netRevenuePaise: 75_000,
      takeRatePercent: 22.5,
      takeRateAllPercent: 22.5,
      completionRatePercent: null,
    });
    expect(at('2026-10-05')).toMatchObject({
      paidDeals: 1,
      revenuePaise: 75_000,
      totalDealValuePaise: 1_000_000,
    });
    expect(at('2026-10-02')).toEqual({
      start: '2026-10-02',
      paidDeals: 0,
      totalDealValuePaise: 0,
      revenuePaise: 0,
      gstPaise: 0,
      creatorsEarnedPaise: 0,
      netRevenuePaise: 0,
      takeRatePercent: null,
      takeRateAllPercent: null,
      completionRatePercent: null,
    });
    // Completion is by the publish date: a on 3 October reached Completed, f on 6 October did not.
    expect(at('2026-10-03').completionRatePercent).toBe(100);
    expect(at('2026-10-06').completionRatePercent).toBe(0);
    // The series adds up to the cards. Each point's deal value is its creator share, fee and GST
    // together, the total of "Where each rupee went".
    expect(points.reduce((sum, p) => sum + p.revenuePaise, 0)).toBe(res.body.cards.revenuePaise);
    for (const p of points) {
      expect(p.totalDealValuePaise).toBe(p.creatorsEarnedPaise + p.revenuePaise + p.gstPaise);
    }
    expect(points.reduce((sum, p) => sum + p.paidDeals, 0)).toBe(res.body.cards.paidDeals);
  });

  it('draws one point a week, starting Monday, from 91 days', async () => {
    await seedTrends();
    const res = await summary('?from=2026-06-01&to=2026-10-09');
    const { bucket, points } = res.body.series as { bucket: string; points: Point[] };
    expect(bucket).toBe('week');
    expect(points[0]!.start).toBe('2026-06-01');
    expect(points.at(-1)!.start).toBe('2026-10-05');
    expect(points).toHaveLength(19);
    const at = (start: string) => points.find((p) => p.start === start)!;
    // Monday 28 September to Sunday 4 October: c is earlier, b is on 1 October.
    expect(at('2026-09-28')).toMatchObject({ paidDeals: 1, revenuePaise: 75_000 });
    expect(at('2026-10-05')).toMatchObject({ paidDeals: 1, totalDealValuePaise: 1_000_000 });
    // 31 August to 6 September holds c (5 September); 7 to 13 September holds d (9 September).
    expect(at('2026-08-31')).toMatchObject({ paidDeals: 1, totalDealValuePaise: 2_000_000 });
    expect(at('2026-09-07')).toMatchObject({ paidDeals: 1, totalDealValuePaise: 500_000 });
    expect(points.reduce((sum, p) => sum + p.paidDeals, 0)).toBe(res.body.cards.paidDeals);
  });

  it('draws a day up to exactly 90 days and a week from 91, and a month above 400', async () => {
    await seedTrends();
    expect((await summary('?from=2026-07-12&to=2026-10-09')).body.series.bucket).toBe('day');
    expect((await summary('?from=2026-07-11&to=2026-10-09')).body.series.bucket).toBe('week');
    expect((await summary('?from=2025-09-05&to=2026-10-09')).body.series.bucket).toBe('week');
    expect((await summary('?from=2025-09-04&to=2026-10-09')).body.series.bucket).toBe('month');
  });

  it('draws one point a month beyond 400 days, with empty months as 0', async () => {
    await seedTrends();
    const res = await summary('?from=2025-01-01&to=2026-10-09');
    const { bucket, points } = res.body.series as { bucket: string; points: Point[] };
    expect(bucket).toBe('month');
    expect(points).toHaveLength(22);
    expect(points[0]).toMatchObject({ start: '2025-01', paidDeals: 0, revenuePaise: 0 });
    expect(points.find((p) => p.start === '2026-09')).toMatchObject({
      paidDeals: 2,
      revenuePaise: 150_000,
    });
    expect(points.find((p) => p.start === '2026-10')).toMatchObject({
      paidDeals: 2,
      revenuePaise: 150_000,
    });
    // Published in September: b, c and d; only d reached Completed.
    expect(points.find((p) => p.start === '2026-09')!.completionRatePercent).toBe(33.3);
  });

  it('runs all time from the first paid or published day to today', async () => {
    await seedTrends();
    const res = await summary();
    const { bucket, points } = res.body.series as { bucket: string; points: Point[] };
    // 2 September to 9 October is 38 days.
    expect(bucket).toBe('day');
    expect(points[0]!.start).toBe('2026-09-02');
    expect(points.at(-1)!.start).toBe('2026-10-09');
    expect(points).toHaveLength(38);
  });

  it('leaves a hidden deal out of every number, and puts it back when it is shown', async () => {
    await seedTrends();
    const before = await summary('?from=2026-09-01&to=2026-09-09');
    expect(before.body.current.paidDeals).toBe(2);
    const [row] = await db.select().from(ownerHiddenDeals);
    await http(app).send('post', `/api/owner/deals/${row!.dealId}/unhide`, owner);
    const after = await summary('?from=2026-09-01&to=2026-09-09');
    expect(after.body.current.paidDeals).toBe(3);
    expect(after.body.current.completionRatePercent).toBe(66.7);
    expect(
      (after.body.series.points as Point[]).find((p) => p.start === '2026-09-03')!.paidDeals,
    ).toBe(1);
  });

  it('never counts the unpaid or the draft deals as paid', async () => {
    await seedTrends();
    const res = await summary('?from=2026-10-06&to=2026-10-06');
    expect(res.body.current.paidDeals).toBe(0);
    // f was published that day, though its fee was never paid.
    expect(res.body.current.completionRatePercent).toBe(0);
  });

  it('refuses unknown fields and half a range', async () => {
    expect((await summary('?surprise=1')).status).toBe(400);
    expect((await summary('?from=2026-10-01')).status).toBe(400);
  });
});
