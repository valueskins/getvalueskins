import { computeBreakdown } from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import type { Express } from 'express';
import { delay, http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { ownerHiddenDeals, payments } from '../../src/db/schema/index.js';
import type { RazorpayClientOptions } from '../../src/razorpay/client.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { NOW, brandWithBilling, http, insertDeal } from '../helpers/deals.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { buildTestEnv } from '../testEnv.js';

/**
 * The owner page's Razorpay data (SPEC 12a): Razorpay's fees and the net, and the settlements.
 * Razorpay is faked at the HTTP layer with msw; any other request to Razorpay fails the test, so
 * nothing here can reach the real API.
 */

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
const RAZORPAY = 'https://api.razorpay.com';
const server = setupServer();
const ist = (wallClock: string) => new Date(`${wallClock}+05:30`);
const MINUTE = 60 * 1000;

let clock: Date;
let app: Express;
let owner: string;

/** What the fake Razorpay answers, and every request it got. */
let fake: {
  /** Fees by payment id; a missing id answers 404. */
  fees: Map<string, number | null>;
  paymentStatus: number;
  slow: boolean;
  settlements: unknown[];
  settlementStatus: number;
  paymentCalls: string[];
  settlementCalls: URL[];
  unexpected: string[];
};

function handlers() {
  return [
    mswHttp.get(`${RAZORPAY}/v1/payments/:id`, async ({ params }) => {
      const id = String(params.id);
      fake.paymentCalls.push(id);
      if (fake.slow) await delay(500);
      if (fake.paymentStatus !== 200) {
        return HttpResponse.json(
          { error: { code: 'SERVER_ERROR' } },
          { status: fake.paymentStatus },
        );
      }
      if (!fake.fees.has(id)) {
        return HttpResponse.json({ error: { code: 'BAD_REQUEST_ERROR' } }, { status: 404 });
      }
      return HttpResponse.json({
        id,
        entity: 'payment',
        order_id: 'order_TESTORDER',
        status: 'captured',
        amount: 88_500,
        currency: 'INR',
        fee: fake.fees.get(id),
        tax: 319,
        email: 'payer@example.test',
        contact: '+910000000000',
      });
    }),
    mswHttp.get(`${RAZORPAY}/v1/settlements`, ({ request }) => {
      const url = new URL(request.url);
      fake.settlementCalls.push(url);
      if (fake.settlementStatus !== 200) {
        return HttpResponse.json(
          { error: { code: 'SERVER_ERROR' } },
          { status: fake.settlementStatus },
        );
      }
      return HttpResponse.json({
        entity: 'collection',
        count: fake.settlements.length,
        // Like Razorpay, only the settlements made from `from` on, when it is sent.
        items: fake.settlements.filter(
          (s) =>
            !url.searchParams.has('from') ||
            (s as { created_at: number }).created_at >= Number(url.searchParams.get('from')),
        ),
      });
    }),
    // Anything else sent to Razorpay is a mistake: the owner page only reads.
    mswHttp.all(`${RAZORPAY}/*`, ({ request }) => {
      fake.unexpected.push(`${request.method} ${new URL(request.url).pathname}`);
      return HttpResponse.json({ error: { code: 'UNEXPECTED' } }, { status: 400 });
    }),
  ];
}

function buildApp(
  options: RazorpayClientOptions = {},
  overrides: Parameters<typeof buildTestEnv>[0] = {},
) {
  return createApp(buildTestEnv({ OWNER_EMAIL: 'owner@example.test', ...overrides }), {
    now: () => clock,
    razorpayClientOptions: { baseDelayMs: 0, sleep: async () => {}, ...options },
  });
}

beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'bypass' });
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  clock = NOW;
  fake = {
    fees: new Map(),
    paymentStatus: 200,
    slow: false,
    settlements: [],
    settlementStatus: 200,
    paymentCalls: [],
    settlementCalls: [],
    unexpected: [],
  };
  server.use(...handlers());
  app = buildApp();
  owner = await ownerSessionCookie(env, NOW);
});
afterEach(() => {
  expect(fake.unexpected).toEqual([]);
  server.resetHandlers();
});
afterAll(async () => {
  server.close();
  await closeDb();
});

/** The frozen money columns of a deal of `rupees` at 18% GST: the fee is ₹750 plus ₹135. */
function money(rupees: number) {
  const b = computeBreakdown(rupees * 100, 1800);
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

let seq = 0;
async function feePayment(
  dealId: string,
  status: 'CAPTURED' | 'FAILED' | 'CREATED',
  fee: number | null,
  tax: number | null,
) {
  seq += 1;
  const paymentId = `pay_TEST${String(seq).padStart(6, '0')}`;
  await db.insert(payments).values({
    dealId,
    type: 'COMMISSION',
    amountPaise: 88_500,
    razorpayOrderId: `order_TEST${String(seq).padStart(6, '0')}`,
    razorpayPaymentId: status === 'CREATED' ? null : paymentId,
    status,
    capturedAt: status === 'CAPTURED' ? NOW : null,
    razorpayFeePaise: fee,
    razorpayTaxPaise: tax,
  });
  return paymentId;
}

let ids: Record<'saved' | 'september' | 'hidden' | 'missing' | 'unpaid', string>;
let missingPaymentId: string;
let savedPaymentId: string;

/**
 * Every paid deal has a ₹750 fee before GST. Razorpay's `fee` includes its GST, so `tax` is never
 * added to it.
 * - saved: fee paid 5 October, Razorpay fee ₹20.89 saved (of which ₹3.19 GST), plus a duplicate
 *   payment marked FAILED for a hand refund, whose fee never counts.
 * - september: fee paid 30 September, Razorpay fee ₹21.00 saved.
 * - hidden: fee paid 2 October, Razorpay fee ₹50.00 saved, hidden by the owner.
 * - missing: fee paid 6 October, no fee saved; Razorpay answers ₹20.50.
 * - unpaid: an open deal with an unpaid order.
 */
async function seed() {
  const brand = await brandWithBilling();
  const id = brand.user.id;
  const saved = await insertDeal(id, 'COMPLETED', {
    ...money(10_000),
    commissionPaidAt: ist('2026-10-05T12:00:00'),
  });
  savedPaymentId = await feePayment(saved.id, 'CAPTURED', 2_089, 319);
  await feePayment(saved.id, 'FAILED', 9_999, 1_525);
  const september = await insertDeal(id, 'CANCELLED', {
    ...money(20_000),
    commissionPaidAt: ist('2026-09-30T23:59:30'),
  });
  await feePayment(september.id, 'CAPTURED', 2_100, 320);
  const hidden = await insertDeal(id, 'COMPLETED', {
    ...money(5_000),
    commissionPaidAt: ist('2026-10-02T09:00:00'),
  });
  await feePayment(hidden.id, 'CAPTURED', 5_000, 763);
  await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
  const missing = await insertDeal(id, 'ADVANCE_PAID', {
    ...money(3_000),
    commissionPaidAt: ist('2026-10-06T10:00:00'),
  });
  missingPaymentId = await feePayment(missing.id, 'CAPTURED', null, null);
  fake.fees.set(missingPaymentId, 2_050);
  const unpaid = await insertDeal(id, 'CONFIRMED', money(4_000));
  await feePayment(unpaid.id, 'CREATED', null, null);
  ids = {
    saved: saved.id,
    september: september.id,
    hidden: hidden.id,
    missing: missing.id,
    unpaid: unpaid.id,
  };
}

const summary = (query = '', target = app) => http(target).get(`/api/owner/summary${query}`, owner);
const dealList = (target = app) => http(target).get('/api/owner/deals', owner);
const dealPage = (id: string, target = app) => http(target).get(`/api/owner/deals/${id}`, owner);
const settlements = (cookie: string | null = owner, target = app) =>
  http(target).get('/api/owner/settlements', cookie ?? undefined);

describe('Razorpay fees and net in the owner summary', () => {
  it('adds the saved fees and fetches a missing one, leaving out hidden deals and the failed duplicate', async () => {
    await seed();
    const res = await summary();
    expect(res.status).toBe(200);
    // saved + september + missing: never the hidden deal's, the FAILED duplicate's, or `tax`.
    expect(res.body.cards).toMatchObject({
      paidDeals: 3,
      revenuePaise: 3 * 75_000,
      razorpayFeesPaise: 2_089 + 2_100 + 2_050,
      netPaise: 3 * 75_000 - (2_089 + 2_100 + 2_050),
    });
    const byMonth = new Map(
      (res.body.months as { month: string }[]).map((m) => [m.month, m] as const),
    );
    expect(byMonth.get('2026-09')).toMatchObject({
      revenuePaise: 75_000,
      razorpayFeesPaise: 2_100,
      netPaise: 72_900,
    });
    expect(byMonth.get('2026-10')).toMatchObject({
      revenuePaise: 150_000,
      razorpayFeesPaise: 2_089 + 2_050,
      netPaise: 150_000 - 4_139,
    });
    // Only the payment without a saved fee was asked of Razorpay.
    expect(fake.paymentCalls).toEqual([missingPaymentId]);
  });

  it('keeps to the range', async () => {
    await seed();
    const res = await summary('?from=2026-09-01&to=2026-09-30');
    expect(res.body.cards).toMatchObject({ razorpayFeesPaise: 2_100, netPaise: 72_900 });
    expect(fake.paymentCalls).toEqual([]);
  });

  it('puts a hidden deal back into the fees when it is shown again', async () => {
    await seed();
    await http(app).send('post', `/api/owner/deals/${ids.hidden}/unhide`, owner);
    const res = await summary();
    expect(res.body.cards.razorpayFeesPaise).toBe(2_089 + 2_100 + 2_050 + 5_000);
  });

  it('gives null fees and net, never zero, when Razorpay fails, and still loads the rest', async () => {
    await seed();
    fake.paymentStatus = 500;
    const res = await summary();
    expect(res.status).toBe(200);
    expect(res.body.cards).toMatchObject({
      paidDeals: 3,
      revenuePaise: 225_000,
      razorpayFeesPaise: null,
      netPaise: null,
    });
    for (const month of res.body.months as { razorpayFeesPaise: unknown; netPaise: unknown }[]) {
      expect(month.razorpayFeesPaise).toBeNull();
      expect(month.netPaise).toBeNull();
    }
    // One try and one retry, then it gives up.
    expect(fake.paymentCalls).toHaveLength(2);

    const deals = await dealList();
    expect(deals.status).toBe(200);
    expect(deals.body.total).toBe(4);
  });

  it('gives the net revenue of the range and of the period before it, and of every point', async () => {
    await seed();
    // 4 to 10 October holds the saved and the missing-fee deals; 27 September to 3 October holds the
    // September deal (the hidden one is left out). The missing fee is asked of Razorpay once.
    const res = await summary('?from=2026-10-04&to=2026-10-10');
    expect(res.body.previousRange).toEqual({ from: '2026-09-27', to: '2026-10-03' });
    expect(res.body.current.netRevenuePaise).toBe(2 * 75_000 - (2_089 + 2_050));
    expect(res.body.previous.netRevenuePaise).toBe(75_000 - 2_100);
    // The fees and the fee before GST are given for both periods, for the Money tab's cards.
    expect(res.body.current.razorpayFeesPaise).toBe(2_089 + 2_050);
    expect(res.body.previous).toMatchObject({ revenuePaise: 75_000, razorpayFeesPaise: 2_100 });
    const points = res.body.series.points as { start: string; netRevenuePaise: number | null }[];
    expect(points.find((p) => p.start === '2026-10-05')!.netRevenuePaise).toBe(75_000 - 2_089);
    expect(points.find((p) => p.start === '2026-10-06')!.netRevenuePaise).toBe(75_000 - 2_050);
    expect(points.find((p) => p.start === '2026-10-07')!.netRevenuePaise).toBe(0);
    expect(fake.paymentCalls).toEqual([missingPaymentId]);
  });

  it('gives a null net revenue, never zero, for the range, the period before and every point when Razorpay fails', async () => {
    await seed();
    fake.paymentStatus = 500;
    const res = await summary('?from=2026-10-04&to=2026-10-10');
    expect(res.status).toBe(200);
    expect(res.body.current).toMatchObject({
      netRevenuePaise: null,
      razorpayFeesPaise: null,
      paidDeals: 2,
    });
    // The period before has no missing fee, so it is still known.
    expect(res.body.previous).toMatchObject({ netRevenuePaise: 75_000 - 2_100, paidDeals: 1 });
    for (const p of res.body.series.points as { netRevenuePaise: unknown }[]) {
      expect(p.netRevenuePaise).toBeNull();
    }
    // The existing failure note is kept, and the other numbers still load.
    expect(res.body.cards).toMatchObject({ razorpayFeesPaise: null, netPaise: null });
    expect(res.body.current.totalDealValuePaise).toBeGreaterThan(0);
    // One try and one retry for the whole request, not one for each total.
    expect(fake.paymentCalls).toHaveLength(2);
  });

  it('gives null when Razorpay takes too long', async () => {
    await seed();
    fake.slow = true;
    const res = await summary('', buildApp({ timeoutMs: 50 }));
    expect(res.status).toBe(200);
    expect(res.body.cards.razorpayFeesPaise).toBeNull();
    expect(res.body.cards.netPaise).toBeNull();
  });

  it('gives null when Razorpay has no fee for the payment, and asks again next time', async () => {
    await seed();
    fake.fees.set(missingPaymentId, null);
    const res = await summary();
    expect(res.body.cards.razorpayFeesPaise).toBeNull();
    fake.fees.set(missingPaymentId, 2_050);
    expect((await summary()).body.cards.razorpayFeesPaise).toBe(6_239);
    expect(fake.paymentCalls).toHaveLength(2);
  });

  it('gives null, not an error, when Razorpay sends a negative fee', async () => {
    await seed();
    fake.fees.set(missingPaymentId, -5);
    const res = await summary();
    expect(res.status).toBe(200);
    expect(res.body.cards.razorpayFeesPaise).toBeNull();
    const deals = await dealList();
    expect(deals.status).toBe(200);
  });

  it('asks Razorpay again for a saved fee that is negative', async () => {
    await seed();
    await db
      .update(payments)
      .set({ razorpayFeePaise: -1 })
      .where(eq(payments.razorpayPaymentId, savedPaymentId));
    fake.fees.set(savedPaymentId, 2_089);
    const res = await summary();
    expect(res.body.cards.razorpayFeesPaise).toBe(6_239);
    expect(fake.paymentCalls.sort()).toEqual([missingPaymentId, savedPaymentId].sort());
  });

  it('gives null rather than asking Razorpay for more than 50 missing fees', async () => {
    const brand = await brandWithBilling();
    for (let i = 0; i < 51; i++) {
      const deal = await insertDeal(brand.user.id, 'COMMISSION_PAID', {
        ...money(2_000),
        commissionPaidAt: ist('2026-10-03T10:00:00'),
      });
      fake.fees.set(await feePayment(deal.id, 'CAPTURED', null, null), 2_000);
    }
    const res = await summary();
    expect(res.body.cards.paidDeals).toBe(51);
    expect(res.body.cards.razorpayFeesPaise).toBeNull();
    expect(fake.paymentCalls).toEqual([]);
  });

  it('keeps an answer for 10 minutes, then asks again', async () => {
    await seed();
    await summary();
    await summary();
    await dealList();
    expect(fake.paymentCalls).toHaveLength(1);

    clock = new Date(NOW.getTime() + 10 * MINUTE - 1);
    await summary();
    expect(fake.paymentCalls).toHaveLength(1);

    clock = new Date(NOW.getTime() + 10 * MINUTE);
    const res = await summary();
    expect(fake.paymentCalls).toHaveLength(2);
    expect(res.body.cards.razorpayFeesPaise).toBe(6_239);
  });

  it('never keeps a failure, so the next load tries again', async () => {
    await seed();
    fake.paymentStatus = 500;
    expect((await summary()).body.cards.razorpayFeesPaise).toBeNull();
    fake.paymentStatus = 200;
    expect((await summary()).body.cards.razorpayFeesPaise).toBe(6_239);
  });

  it('calls nothing and gives null without Razorpay keys', async () => {
    await seed();
    const noKeys = buildApp({}, { RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '' });
    const res = await summary('', noKeys);
    expect(res.body.cards.razorpayFeesPaise).toBeNull();
    expect(fake.paymentCalls).toEqual([]);
  });
});

describe('Razorpay fee and net on each deal', () => {
  it('shows the fee and net on the deal table and the deal page', async () => {
    await seed();
    const res = await dealList();
    const byId = new Map((res.body.items as { id: string }[]).map((row) => [row.id, row] as const));
    expect(byId.get(ids.saved)).toMatchObject({
      razorpayFeePaise: 2_089,
      netPaise: 72_911,
      razorpayFeeUnavailable: false,
    });
    expect(byId.get(ids.missing)).toMatchObject({
      razorpayFeePaise: 2_050,
      netPaise: 72_950,
      razorpayFeeUnavailable: false,
    });
    expect(byId.get(ids.unpaid)).toMatchObject({
      razorpayFeePaise: null,
      netPaise: null,
      razorpayFeeUnavailable: false,
    });

    const page = await dealPage(ids.missing);
    expect(page.body.deal).toMatchObject({ razorpayFeePaise: 2_050, netPaise: 72_950 });
  });

  it('marks only the deal whose fee could not be loaded', async () => {
    await seed();
    fake.paymentStatus = 500;
    const res = await dealList();
    const byId = new Map((res.body.items as { id: string }[]).map((row) => [row.id, row] as const));
    expect(byId.get(ids.missing)).toMatchObject({
      razorpayFeePaise: null,
      netPaise: null,
      razorpayFeeUnavailable: true,
    });
    expect(byId.get(ids.saved)).toMatchObject({ razorpayFeePaise: 2_089, netPaise: 72_911 });

    const page = await dealPage(ids.missing);
    expect(page.status).toBe(200);
    expect(page.body.deal.razorpayFeeUnavailable).toBe(true);
  });
});

describe('GET /api/owner/settlements', () => {
  /** 12 settlements, one a day from 1 October, in no particular order. */
  function twelveSettlements() {
    return Array.from({ length: 12 }, (_, i) => {
      const day = ((i * 5) % 12) + 1;
      return {
        id: `setl_TEST${String(day).padStart(4, '0')}`,
        entity: 'settlement',
        amount: day * 100_000,
        status: day === 12 ? 'created' : 'processed',
        fees: 0,
        tax: 0,
        utr: day === 12 ? null : `UTRTEST${day}`,
        created_at: Math.floor(
          ist(`2026-09-${String(day + 10).padStart(2, '0')}T10:00:00`).getTime() / 1000,
        ),
      };
    });
  }

  it('refuses a request without an owner session, an admin or a brand session included', async () => {
    const admin = await adminUser();
    const brand = await brandWithBilling();
    for (const cookie of [null, admin.cookie, brand.cookie]) {
      expect((await settlements(cookie)).status).toBe(401);
    }
    expect(fake.settlementCalls).toEqual([]);
  });

  it('shows the latest 10, newest first, asking for the last 60 days', async () => {
    fake.settlements = twelveSettlements();
    const res = await settlements();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const list = res.body.settlements as { id: string }[];
    expect(list).toHaveLength(10);
    expect(list.map((s) => s.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `setl_TEST${String(12 - i).padStart(4, '0')}`),
    );
    expect(list[0]).toEqual({
      id: 'setl_TEST0012',
      amountPaise: 1_200_000,
      feesPaise: 0,
      taxPaise: 0,
      status: 'created',
      utr: null,
      createdAt: ist('2026-09-22T10:00:00').toISOString(),
    });
    expect(list[1]).toMatchObject({ status: 'processed', utr: 'UTRTEST11' });

    const sent = fake.settlementCalls[0]!;
    expect(sent.searchParams.get('count')).toBe('100');
    expect(Number(sent.searchParams.get('from'))).toBe(
      Math.floor((NOW.getTime() - 60 * 24 * 60 * MINUTE) / 1000),
    );
  });

  it('looks further back when the last 60 days have fewer than 10', async () => {
    const at = (daysAgo: number, n: number) => ({
      id: `setl_TESTOLD${daysAgo}x${n}`,
      entity: 'settlement',
      amount: 100_000,
      status: 'processed',
      fees: 0,
      tax: 0,
      utr: `UTROLD${daysAgo}x${n}`,
      created_at: Math.floor((NOW.getTime() - daysAgo * 24 * 60 * MINUTE) / 1000),
    });
    fake.settlements = [
      ...[1, 2, 3].map((n) => at(10, n)),
      ...[1, 2, 3, 4, 5].map((n) => at(200, n)),
      ...[1, 2, 3, 4].map((n) => at(800, n)),
    ];
    const res = await settlements();
    const list = res.body.settlements as { id: string }[];
    expect(list).toHaveLength(10);
    expect(list.slice(0, 3).every((s) => s.id.startsWith('setl_TESTOLD10x'))).toBe(true);
    expect(list.slice(8).every((s) => s.id.startsWith('setl_TESTOLD800x'))).toBe(true);
    expect(fake.settlementCalls).toHaveLength(3);
    expect(fake.settlementCalls[2]!.searchParams.has('from')).toBe(false);
  });

  it('keeps the answer for 10 minutes', async () => {
    fake.settlements = twelveSettlements();
    await settlements();
    await settlements();
    expect(fake.settlementCalls).toHaveLength(1);
    clock = new Date(NOW.getTime() + 10 * MINUTE);
    await settlements();
    expect(fake.settlementCalls).toHaveLength(2);
  });

  it('gives null, not an empty list, when Razorpay fails, and tries again next time', async () => {
    fake.settlementStatus = 503;
    const failed = await settlements();
    expect(failed.status).toBe(200);
    expect(failed.body).toEqual({ settlements: null });

    fake.settlementStatus = 200;
    fake.settlements = [];
    const empty = await settlements();
    expect(empty.body).toEqual({ settlements: [] });
  });

  it('calls nothing and gives null without Razorpay keys', async () => {
    const noKeys = buildApp({}, { RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '' });
    const res = await settlements(owner, noKeys);
    expect(res.body).toEqual({ settlements: null });
    expect(fake.settlementCalls).toEqual([]);
  });
});
