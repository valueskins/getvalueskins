import { OWNER_KIND_FILTERS, ownerFunnelStagesFor } from '@valueskins/shared';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import {
  dealProducts,
  dealReturns,
  dealShipments,
  directPayments,
  disputes,
  emailLog,
  ownerHiddenDeals,
} from '../../src/db/schema/index.js';
import { classifyFunnelDeal, type FunnelDealInput } from '../../src/owner/funnel.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import {
  NOW,
  brandWithBilling,
  breakdownColumns,
  creatorWithPayout,
  http,
  insertBarterDeal,
  insertDeal,
} from '../helpers/deals.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
let app: Express;
let owner: string;

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
/** An India Standard Time wall clock time, as an instant. */
const ist = (local: string) => new Date(`${local}+05:30`);

beforeAll(async () => {
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  app = createApp(env, { now: () => NOW });
  owner = await ownerSessionCookie(env, NOW);
});
afterAll(closeDb);

const get = (path: string, cookie: string | null = owner) =>
  http(app).get(path, cookie ?? undefined);

type Kind = 'ALL' | 'PAID' | 'BARTER_LOCATION' | 'BARTER_PRODUCTS';
const KINDS: Kind[] = ['ALL', 'PAID', 'BARTER_LOCATION', 'BARTER_PRODUCTS'];

/** Normal deals and barter deals of every shape, this month and last, one of them hidden. */
async function mixedWorld() {
  const brand = await brandWithBilling();
  const creator = await creatorWithPayout();
  const base = { creatorId: creator.user.id };
  const paid = (status: Parameters<typeof insertDeal>[1], commissionPaidAt: Date) =>
    insertDeal(brand.user.id, status, { ...base, commissionPaidAt });

  const p1 = await paid('COMPLETED', ist('2026-10-02T12:00:00'));
  const p2 = await paid('APPROVED', ist('2026-10-03T12:00:00'));
  const p0 = await paid('COMPLETED', ist('2026-09-02T12:00:00'));
  const l1 = await insertBarterDeal(brand.user.id, 'BARTER_LOCATION', 'COMPLETED', 0, {
    ...base,
    commissionPaidAt: ist('2026-10-04T12:00:00'),
  });
  const l2 = await insertBarterDeal(brand.user.id, 'BARTER_LOCATION', 'CONTENT_UPLOADED', 500, {
    ...base,
    commissionPaidAt: ist('2026-10-05T12:00:00'),
  });
  const l0 = await insertBarterDeal(brand.user.id, 'BARTER_LOCATION', 'COMPLETED', 0, {
    ...base,
    commissionPaidAt: ist('2026-09-03T12:00:00'),
  });
  const x1 = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', 'COMMISSION_PAID', 0, {
    ...base,
    commissionPaidAt: ist('2026-10-06T12:00:00'),
  });
  const x2 = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', 'APPROVED', 300, {
    ...base,
    commissionPaidAt: ist('2026-10-04T12:00:00'),
    productDisposition: 'RETURN',
    productReceivedAt: ist('2026-10-05T12:00:00'),
  });
  const hidden = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', 'COMMISSION_PAID', 0, {
    ...base,
    commissionPaidAt: ist('2026-10-06T12:00:00'),
  });
  await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
  await db.insert(dealProducts).values([
    { dealId: x1.id, position: 0, name: 'Serum', quantity: 2 },
    { dealId: x2.id, position: 0, name: 'Lamp', quantity: 1 },
    { dealId: x2.id, position: 1, name: 'Cable', quantity: 3 },
  ]);
  return { brand, creator, p1, p2, p0, l1, l2, l0, x1, x2, hidden };
}

describe('the kind query parameter, on every route', () => {
  it('is one shared definition: an unknown kind is a 400 on every route that takes it', async () => {
    const w = await mixedWorld();
    for (const path of [
      '/api/owner/summary',
      '/api/owner/deals',
      `/api/owner/deals/${w.p1.id}`,
      '/api/owner/funnel',
      '/api/owner/in-progress',
      '/api/owner/attention',
      '/api/owner/health',
      '/api/owner/leaderboards',
      '/api/owner/creators',
      '/api/owner/brands',
      '/api/owner/export/deals',
      '/api/owner/export/months',
      '/api/owner/export/creators',
      '/api/owner/export/brands',
    ]) {
      expect((await get(`${path}?kind=GIFT`)).status, path).toBe(400);
      expect((await get(`${path}?kind=paid`)).status, path).toBe(400);
    }
    expect([...OWNER_KIND_FILTERS]).toEqual(['ALL', 'PAID', 'BARTER_LOCATION', 'BARTER_PRODUCTS']);
  });

  it('is refused by the routes that are not about deals', async () => {
    expect((await get('/api/owner/users/summary?kind=PAID')).status).toBe(400);
  });

  it('refuses a request without an owner session on every route, with and without kind', async () => {
    const w = await mixedWorld();
    const admin = await adminUser();
    for (const path of [
      '/api/owner/summary',
      '/api/owner/deals',
      `/api/owner/deals/${w.p1.id}`,
      '/api/owner/funnel',
      '/api/owner/in-progress',
      '/api/owner/attention',
      '/api/owner/health',
      '/api/owner/leaderboards',
      '/api/owner/creators',
      '/api/owner/brands',
      '/api/owner/export/deals',
      '/api/owner/export/months',
      '/api/owner/export/creators',
      '/api/owner/export/brands',
    ]) {
      for (const query of ['', '?kind=BARTER_PRODUCTS']) {
        expect((await get(path + query, null)).status, path).toBe(401);
        expect((await get(path + query, admin.cookie)).status, path).toBe(401);
        expect((await get(path + query, w.brand.cookie)).status, path).toBe(401);
      }
    }
  });

  it('echoes the kind it computed for, ALL when none was given', async () => {
    await mixedWorld();
    for (const path of [
      '/api/owner/summary',
      '/api/owner/deals',
      '/api/owner/funnel',
      '/api/owner/in-progress',
      '/api/owner/attention',
      '/api/owner/health',
      '/api/owner/leaderboards',
      '/api/owner/creators',
      '/api/owner/brands',
    ]) {
      expect((await get(path)).body.kind, path).toBe('ALL');
      for (const kind of KINDS) {
        expect((await get(`${path}?kind=${kind}`)).body.kind, `${path} ${kind}`).toBe(kind);
      }
    }
  });
});

describe('the summary and the take rate, for each kind', () => {
  it('counts the deals of each kind, and the three kinds add up to every deal', async () => {
    await mixedWorld();
    const summary = (kind: Kind) =>
      get(`/api/owner/summary?kind=${kind}&from=2026-10-01&to=2026-10-09`);
    const [all, paid, location, products] = await Promise.all(KINDS.map(summary));
    // In October: p1, p2 | l1, l2 | x1, x2 (the hidden products deal is left out).
    expect(all.body.cards.dealsByKind).toEqual({ PAID: 2, BARTER_LOCATION: 2, BARTER_PRODUCTS: 2 });
    expect(paid.body.cards.dealsByKind).toEqual({
      PAID: 2,
      BARTER_LOCATION: 0,
      BARTER_PRODUCTS: 0,
    });
    expect(location.body.cards.dealsByKind.BARTER_LOCATION).toBe(2);
    expect(products.body.cards.dealsByKind.BARTER_PRODUCTS).toBe(2);
    for (const field of ['paidDeals', 'revenuePaise', 'totalDealValuePaise', 'gstPaise'] as const) {
      expect(
        paid.body.cards[field] + location.body.cards[field] + products.body.cards[field],
        field,
      ).toBe(all.body.cards[field]);
    }
    // The months and the series follow the same filter.
    const sum = (body: typeof all.body) =>
      body.series.points.reduce((n: number, p: { paidDeals: number }) => n + p.paidDeals, 0);
    expect(sum(paid.body)).toBe(2);
    expect(sum(all.body)).toBe(6);
    expect(
      paid.body.months.reduce((n: number, m: { paidDeals: number }) => n + m.paidDeals, 0),
    ).toBe(2);
  });

  it('gives dealsByKind for the previous period too', async () => {
    await mixedWorld();
    const res = await get('/api/owner/summary?from=2026-10-01&to=2026-10-09');
    expect(res.body.previousRange).toEqual({ from: '2026-09-01', to: '2026-09-09' });
    // p0 and l0 were paid in September.
    expect(res.body.previous.dealsByKind).toEqual({
      PAID: 1,
      BARTER_LOCATION: 1,
      BARTER_PRODUCTS: 0,
    });
    expect(res.body.current.dealsByKind).toEqual(res.body.cards.dealsByKind);
    const location = await get(
      '/api/owner/summary?kind=BARTER_LOCATION&from=2026-10-01&to=2026-10-09',
    );
    expect(location.body.previous.dealsByKind).toEqual({
      PAID: 0,
      BARTER_LOCATION: 1,
      BARTER_PRODUCTS: 0,
    });
  });

  it('has a take rate of normal deals only, and one over every kind', async () => {
    await mixedWorld();
    const [all, paid] = await Promise.all(
      (['ALL', 'PAID'] as const).map((kind) =>
        get(`/api/owner/summary?kind=${kind}&from=2026-10-01&to=2026-10-09`),
      ),
    );
    const money = breakdownColumns();
    // Normal deals: revenue over total deal value, one decimal, from normal deals alone.
    const normalRate =
      Math.round((2 * money.commissionBasePaise * 1000) / (2 * money.budgetPaise)) / 10;
    expect(all.body.current.takeRatePercent).toBe(normalRate);
    expect(all.body.current.takeRatePercent).toBe(paid.body.current.takeRatePercent);
    // Over every kind the barter deals pull it up: their budget is the fee plus little or no money.
    const { revenuePaise, totalDealValuePaise } = all.body.cards;
    expect(all.body.current.takeRateAllPercent).toBe(
      Math.round((revenuePaise * 1000) / totalDealValuePaise) / 10,
    );
    expect(all.body.current.takeRateAllPercent).toBeGreaterThan(all.body.current.takeRatePercent);
    // With a normal-deal filter the two are the same number.
    expect(paid.body.current.takeRateAllPercent).toBe(paid.body.current.takeRatePercent);
    // The series carries both.
    const point = all.body.series.points.find((p: { start: string }) => p.start === '2026-10-04')!;
    expect(point.takeRatePercent).toBeNull();
    expect(point.takeRateAllPercent).toBeGreaterThan(0);
    const normalDay = all.body.series.points.find(
      (p: { start: string }) => p.start === '2026-10-02',
    )!;
    expect(normalDay.takeRatePercent).toBe(normalRate);
    expect(normalDay.takeRateAllPercent).toBe(normalRate);
  });

  it('has no take rate of normal deals under a barter kind, and the rate of that kind in the other', async () => {
    await mixedWorld();
    for (const kind of ['BARTER_LOCATION', 'BARTER_PRODUCTS'] as const) {
      const res = await get(`/api/owner/summary?kind=${kind}&from=2026-10-01&to=2026-10-09`);
      expect(res.body.current.takeRatePercent, kind).toBeNull();
      expect(res.body.current.takeRateAllPercent, kind).toBeGreaterThan(0);
      for (const point of res.body.series.points) expect(point.takeRatePercent).toBeNull();
    }
  });

  it('has no take rate at all when there are no normal deals, or no deals', async () => {
    const brand = await brandWithBilling();
    await insertBarterDeal(brand.user.id, 'BARTER_LOCATION', 'COMPLETED', 0, {
      commissionPaidAt: ist('2026-10-04T12:00:00'),
    });
    const barterOnly = await get('/api/owner/summary?from=2026-10-01&to=2026-10-09');
    expect(barterOnly.body.current.takeRatePercent).toBeNull();
    expect(barterOnly.body.current.takeRateAllPercent).toBeGreaterThan(0);
    const none = await get('/api/owner/summary?kind=PAID&from=2026-10-01&to=2026-10-09');
    expect(none.body.current.takeRatePercent).toBeNull();
    expect(none.body.current.takeRateAllPercent).toBeNull();
    expect(none.body.previous.takeRatePercent).toBeNull();
  });

  it('completion rate and the all-time series follow the kind', async () => {
    await mixedWorld();
    const paid = await get('/api/owner/summary?kind=PAID');
    expect(paid.body.series.points.length).toBeGreaterThan(0);
    expect(paid.body.cards.paidDeals).toBe(3);
    // Published by NOW: p1 and p2 and p0, of which p1 and p0 are completed.
    expect(paid.body.current.completionRatePercent).toBe(66.7);
    const products = await get('/api/owner/summary?kind=BARTER_PRODUCTS');
    expect(products.body.current.completionRatePercent).toBe(0);
  });
});

describe('the deal list and the deal detail', () => {
  it('lists the deals of one kind only, with the total, and every barter column', async () => {
    const w = await mixedWorld();
    const total = async (kind: Kind) => (await get(`/api/owner/deals?kind=${kind}`)).body.total;
    // The hidden products deal is left out of the list unless asked for.
    expect(await total('ALL')).toBe(8);
    expect(await total('PAID')).toBe(3);
    expect(await total('BARTER_LOCATION')).toBe(3);
    expect(await total('BARTER_PRODUCTS')).toBe(2);
    const hiddenToo = await get('/api/owner/deals?kind=BARTER_PRODUCTS&showHidden=true');
    expect(hiddenToo.body.total).toBe(3);
    const products = (await get('/api/owner/deals?kind=BARTER_PRODUCTS')).body.items;
    expect(products.every((d: { kind: string }) => d.kind === 'BARTER_PRODUCTS')).toBe(true);
    const x2 = products.find((d: { id: string }) => d.id === w.x2.id);
    expect(x2).toMatchObject({
      productDisposition: 'RETURN',
      productLineCount: 2,
      latestShipmentStatus: null,
      latestReturnStatus: null,
    });
    const paid = (await get('/api/owner/deals?kind=PAID')).body.items[0];
    expect(paid).toMatchObject({
      productDisposition: null,
      productLineCount: 0,
      latestShipmentStatus: null,
      latestReturnStatus: null,
    });
  });

  it('shows the latest shipment status and the latest return status of a products deal', async () => {
    const w = await mixedWorld();
    await db.insert(dealShipments).values([
      {
        dealId: w.x1.id,
        courierName: 'Delhivery',
        trackingId: 'DL-0001',
        recordedBy: w.brand.user.id,
        recordedAt: ago(5),
        disputedAt: ago(4),
        disputeReason: 'Empty box',
      },
      {
        dealId: w.x1.id,
        courierName: 'Delhivery',
        trackingId: 'DL-0002',
        recordedBy: w.brand.user.id,
        recordedAt: ago(3),
      },
    ]);
    await db.insert(dealReturns).values({
      dealId: w.x2.id,
      courierName: 'BlueDart',
      trackingId: 'BD-0001',
      recordedBy: w.creator.user.id,
      recordedAt: ago(1),
    });
    const items = (await get('/api/owner/deals?kind=BARTER_PRODUCTS')).body.items;
    const byId = (id: string) => items.find((d: { id: string }) => d.id === id);
    expect(byId(w.x1.id).latestShipmentStatus).toBe('AWAITING_CONFIRMATION');
    expect(byId(w.x2.id).latestReturnStatus).toBe('AWAITING_CONFIRMATION');
  });

  it('answers 404 for a deal of another kind when a kind is given, and the deal otherwise', async () => {
    const w = await mixedWorld();
    expect((await get(`/api/owner/deals/${w.x1.id}`)).status).toBe(200);
    expect((await get(`/api/owner/deals/${w.x1.id}?kind=ALL`)).status).toBe(200);
    expect((await get(`/api/owner/deals/${w.x1.id}?kind=BARTER_PRODUCTS`)).status).toBe(200);
    for (const kind of ['PAID', 'BARTER_LOCATION']) {
      const res = await get(`/api/owner/deals/${w.x1.id}?kind=${kind}`);
      expect(res.status, kind).toBe(404);
      expect(JSON.stringify(res.body)).not.toContain(w.x1.shortId);
    }
    const paid = await get(`/api/owner/deals/${w.p1.id}?kind=PAID`);
    expect(paid.body.kind).toBe('PAID');
    expect(paid.body.products).toEqual([]);
    expect(paid.body.productValueInformation).toBeNull();
    expect(paid.body.shipments).toEqual([]);
    expect(paid.body.returns).toEqual([]);
  });

  it('adds the product lines, the product value as information, the shipments and the returns', async () => {
    const w = await mixedWorld();
    await db.insert(dealShipments).values({
      dealId: w.x2.id,
      courierName: 'Delhivery',
      trackingId: 'DL-777',
      recordedBy: w.brand.user.id,
      recordedAt: ago(4),
      receivedAt: ago(3),
      receivedBy: w.creator.user.id,
    });
    await db.insert(dealReturns).values({
      dealId: w.x2.id,
      courierName: 'BlueDart',
      trackingId: 'BD-9',
      recordedBy: w.creator.user.id,
      recordedAt: ago(1),
      disputedAt: ago(0.5),
      disputeReason: 'Nothing arrived',
    });
    const res = await get(`/api/owner/deals/${w.x2.id}`);
    expect(res.status).toBe(200);
    expect(res.body.products).toEqual([
      { name: 'Lamp', quantity: 1 },
      { name: 'Cable', quantity: 3 },
    ]);
    // Information only: it names itself so, and is not in any money field of the row.
    expect(res.body.productValueInformation).toEqual({
      retailPricePaise: 1_500_00,
      informationOnly: true,
    });
    expect(res.body.deal.budgetPaise).not.toBe(1_500_00);
    expect(res.body.deal).toMatchObject({
      productDisposition: 'RETURN',
      productLineCount: 2,
      latestShipmentStatus: 'RECEIVED',
      latestReturnStatus: 'NOT_RECEIVED',
    });
    expect(res.body.shipments).toHaveLength(1);
    expect(res.body.shipments[0]).toMatchObject({ trackingId: 'DL-777', status: 'RECEIVED' });
    expect(res.body.returns[0]).toMatchObject({ trackingId: 'BD-9', status: 'NOT_RECEIVED' });
    // No address yet: the masked form says so.
    expect(res.body.shippingAddress).toEqual({ entered: false, masked: null });
  });

  it('gives a barter deal its terms and shipping state, and a normal deal none', async () => {
    const w = await mixedWorld();
    expect((await get(`/api/owner/deals/${w.p1.id}`)).body.barter).toBeNull();
    expect((await get(`/api/owner/deals/${w.l1.id}`)).body.barter).toEqual({
      courierPartner: null,
      shipWithinDays: null,
      contentDueDays: null,
      shipByDate: null,
      shippingOverdue: false,
    });
    const products = await get(`/api/owner/deals/${w.x1.id}`);
    expect(products.body.barter).toMatchObject({
      courierPartner: 'Delhivery',
      shipWithinDays: 5,
      contentDueDays: 14,
    });
  });

  it('says shipping is overdue past the ship-by date with nothing shipped, and not once shipped', async () => {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout();
    // The clock is 9 October 2026; the ship-by date was 8 October.
    const late = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', 'COMMISSION_PAID', 0, {
      creatorId: creator.user.id,
      commissionPaidAt: ago(5),
      shipByDate: '2026-10-08',
    });
    const onTime = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', 'COMMISSION_PAID', 0, {
      creatorId: creator.user.id,
      commissionPaidAt: ago(1),
      shipByDate: '2026-10-09',
    });
    const late1 = await get(`/api/owner/deals/${late.id}`);
    expect(late1.body.barter).toMatchObject({ shipByDate: '2026-10-08', shippingOverdue: true });
    expect((await get(`/api/owner/deals/${onTime.id}`)).body.barter.shippingOverdue).toBe(false);

    await db.insert(dealShipments).values({
      dealId: late.id,
      courierName: 'Delhivery',
      trackingId: 'DL-1',
      recordedBy: brand.user.id,
      recordedAt: ago(0.1),
    });
    expect((await get(`/api/owner/deals/${late.id}`)).body.barter.shippingOverdue).toBe(false);
  });

  it('gives a location deal no product, shipment or address fields', async () => {
    const w = await mixedWorld();
    const res = await get(`/api/owner/deals/${w.l1.id}`);
    expect(res.body.products).toEqual([]);
    expect(res.body.productValueInformation).toBeNull();
    expect(res.body.shipments).toEqual([]);
    expect(res.body.returns).toEqual([]);
    expect(res.body.shippingAddress).toBeNull();
  });
});

describe('money in progress, the people lists and the exports follow the kind', () => {
  it('counts what creators are owed for one kind at a time', async () => {
    await mixedWorld();
    const progress = async (kind: Kind) => (await get(`/api/owner/in-progress?kind=${kind}`)).body;
    // Owed: p2 (approved, nothing paid yet) and l2 (content uploaded, money 500).
    // x2 is approved with money 300 and a return, so it is owed too. l1 owes nothing.
    expect((await progress('ALL')).totalCount).toBe(3);
    expect((await progress('PAID')).totalCount).toBe(1);
    expect((await progress('BARTER_LOCATION')).totalCount).toBe(1);
    expect((await progress('BARTER_PRODUCTS')).totalCount).toBe(1);
    const all = await progress('ALL');
    const parts = await Promise.all(
      (['PAID', 'BARTER_LOCATION', 'BARTER_PRODUCTS'] as const).map(progress),
    );
    expect(parts.reduce((n, p) => n + p.totalOwedPaise, 0)).toBe(all.totalOwedPaise);
  });

  it('never puts a barter deal in an advance stage: content before approval, final after it', async () => {
    const w = await mixedWorld();
    const base = { creatorId: w.creator.user.id, commissionPaidAt: ist('2026-10-06T12:00:00') };
    const feePaid = await insertBarterDeal(
      w.brand.user.id,
      'BARTER_LOCATION',
      'COMMISSION_PAID',
      400,
      base,
    );
    const received = await insertBarterDeal(
      w.brand.user.id,
      'BARTER_PRODUCTS',
      'PRODUCT_RECEIVED',
      200,
      { ...base, productReceivedAt: ist('2026-10-07T12:00:00') },
    );
    const body = (await get('/api/owner/in-progress')).body as {
      groups: { key: string; deals: { id: string }[] }[];
    };
    const groupOf = (id: string) => body.groups.find((g) => g.deals.some((d) => d.id === id))?.key;
    const barterIds = [w.l2.id, w.x2.id, feePaid.id, received.id];
    for (const id of barterIds) expect(groupOf(id)).not.toMatch(/^ADVANCE_/);
    expect(groupOf(feePaid.id)).toBe('CONTENT');
    expect(groupOf(received.id)).toBe('CONTENT');
    expect(groupOf(w.l2.id)).toBe('CONTENT');
    expect(groupOf(w.x2.id)).toBe('FINAL_DUE');
    // A barter deal with no money is owed nothing, so it is in no stage.
    expect(groupOf(w.x1.id)).toBeUndefined();
  });

  it('narrows the deal columns of the creators and brands lists, not the people', async () => {
    const w = await mixedWorld();
    const creators = async (kind: Kind) =>
      (await get(`/api/owner/creators?kind=${kind}`)).body.items.find(
        (c: { id: string }) => c.id === w.creator.user.id,
      );
    const all = await creators('ALL');
    // Every confirmed deal of the creator, the hidden one left out.
    expect(all.dealsConfirmed).toBe(8);
    expect((await creators('PAID')).dealsConfirmed).toBe(3);
    expect((await creators('BARTER_LOCATION')).dealsConfirmed).toBe(3);
    expect((await creators('BARTER_PRODUCTS')).dealsConfirmed).toBe(2);
    expect(
      (await creators('PAID')).totalEarnedPaise +
        (await creators('BARTER_LOCATION')).totalEarnedPaise +
        (await creators('BARTER_PRODUCTS')).totalEarnedPaise,
    ).toBe(all.totalEarnedPaise);
    // The list still has the same people whatever the kind.
    expect((await get('/api/owner/creators?kind=BARTER_PRODUCTS')).body.total).toBe(1);

    const brands = async (kind: Kind) =>
      (await get(`/api/owner/brands?kind=${kind}`)).body.items.find(
        (b: { id: string }) => b.id === w.brand.user.id,
      );
    expect((await brands('ALL')).dealsFeePaid).toBe(9 - 1);
    expect((await brands('PAID')).dealsFeePaid).toBe(3);
    expect((await brands('BARTER_PRODUCTS')).dealsFeePaid).toBe(2);
    expect((await brands('BARTER_LOCATION')).feesPaidPaise).toBe(3 * 75_000);
  });

  it('leaves the sign-up numbers alone', async () => {
    await mixedWorld();
    const res = await get('/api/owner/users/summary');
    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty('kind');
  });

  it('narrows the leaderboards and every CSV file, and keeps the file names', async () => {
    await mixedWorld();
    const rows = (text: string) => text.split('\r\n').filter((r) => r !== '').length - 1;
    const deals = async (kind: Kind) => (await get(`/api/owner/export/deals?kind=${kind}`)).text;
    expect(rows(await deals('ALL'))).toBe(8);
    expect(rows(await deals('PAID'))).toBe(3);
    expect(rows(await deals('BARTER_PRODUCTS'))).toBe(2);
    const months = async (kind: Kind) =>
      (await get(`/api/owner/export/months?kind=${kind}&from=2026-09-01&to=2026-10-31`)).text;
    expect(await months('BARTER_PRODUCTS')).not.toBe(await months('PAID'));
    const file = await get('/api/owner/export/months?kind=PAID&from=2026-09-01&to=2026-10-31');
    expect(file.headers['content-disposition']).toBe(
      'attachment; filename="valueskins-months-2026-09-01-2026-10-31.csv"',
    );
    const board = await get('/api/owner/leaderboards?kind=BARTER_LOCATION');
    expect(board.status).toBe(200);
    expect(board.body.brandsByDeals[0].count).toBe(3);
    expect((await get('/api/owner/leaderboards?kind=PAID')).body.brandsByDeals[0].count).toBe(3);
  });
});

describe('the funnel, by kind', () => {
  const stageKeys = async (kind: Kind) =>
    (await get(`/api/owner/funnel?kind=${kind}`)).body.stages.map((s: { key: string }) => s.key);

  const COMMON = [
    'DRAFTED',
    'PUBLISHED',
    'APPLIED',
    'CONFIRMED',
    'FEE_PAID',
    'CONTENT_UPLOADED',
    'APPROVED',
    'COMPLETED',
  ];

  it('returns the stage list for each kind, so the web never hard-codes it', async () => {
    expect(await stageKeys('ALL')).toEqual(COMMON);
    expect(await stageKeys('BARTER_LOCATION')).toEqual(COMMON);
    expect(await stageKeys('PAID')).toEqual([
      ...COMMON.slice(0, 5),
      'ADVANCE_CONFIRMED',
      ...COMMON.slice(5),
    ]);
    expect(await stageKeys('BARTER_PRODUCTS')).toEqual([
      ...COMMON.slice(0, 5),
      'PRODUCT_RECEIVED',
      ...COMMON.slice(5),
    ]);
    for (const kind of KINDS) {
      expect(
        (await get(`/api/owner/funnel?kind=${kind}`)).body.stages.map(
          (s: { key: string }) => s.key,
        ),
      ).toEqual(ownerFunnelStagesFor(kind).map((s) => s.key));
    }
    const labels = (await get('/api/owner/funnel?kind=BARTER_PRODUCTS')).body.stages.map(
      (s: { label: string }) => s.label,
    );
    expect(labels).toContain('Products received');
    expect(labels).not.toContain('Advance confirmed');
  });

  it('counts each deal at the stages of its kind, a barter deal that skipped Approved included', async () => {
    await mixedWorld();
    const counts = async (kind: Kind) =>
      Object.fromEntries(
        (await get(`/api/owner/funnel?kind=${kind}`)).body.stages.map(
          (s: { key: string; count: number }) => [s.key, s.count],
        ),
      );
    // l1 and l0 completed with nothing owed and no approval date: they still count at Approved.
    expect(await counts('BARTER_LOCATION')).toEqual({
      DRAFTED: 3,
      PUBLISHED: 3,
      APPLIED: 3,
      CONFIRMED: 3,
      FEE_PAID: 3,
      CONTENT_UPLOADED: 3,
      APPROVED: 2,
      COMPLETED: 2,
    });
    expect(await counts('PAID')).toEqual({
      DRAFTED: 3,
      PUBLISHED: 3,
      APPLIED: 3,
      CONFIRMED: 3,
      FEE_PAID: 3,
      ADVANCE_CONFIRMED: 3,
      CONTENT_UPLOADED: 3,
      APPROVED: 3,
      COMPLETED: 2,
    });
    // x1 only paid the fee; x2 is approved with its products received. The hidden deal is left out.
    expect(await counts('BARTER_PRODUCTS')).toEqual({
      DRAFTED: 2,
      PUBLISHED: 2,
      APPLIED: 2,
      CONFIRMED: 2,
      FEE_PAID: 2,
      PRODUCT_RECEIVED: 1,
      CONTENT_UPLOADED: 1,
      APPROVED: 1,
      COMPLETED: 0,
    });
    const all = await counts('ALL');
    expect(all.DRAFTED).toBe(8);
    expect(all).not.toHaveProperty('ADVANCE_CONFIRMED');
    expect(all).not.toHaveProperty('PRODUCT_RECEIVED');
  });

  const input = (overrides: Partial<FunnelDealInput>): FunnelDealInput => ({
    status: 'OPEN',
    createdAt: ago(10),
    revisionCount: 0,
    applicationCount: 0,
    firstApplicationAt: null,
    publishedAt: null,
    confirmedAt: null,
    commissionPaidAt: null,
    advancePaidAt: null,
    contentUploadedAt: null,
    approvedAt: null,
    completedAt: null,
    eventAt: {},
    cancelledEvent: false,
    cancelledFrom: null,
    ...overrides,
  });

  it('counts a stage a funnel does not have as the stage before it', () => {
    const advance = classifyFunnelDeal(input({ status: 'ADVANCE_PAID' }), 'ALL');
    expect(advance.reached.FEE_PAID).toBe(true);
    expect(advance.reached.CONTENT_UPLOADED).toBe(false);
    const received = classifyFunnelDeal(input({ status: 'PRODUCT_RECEIVED' }), 'ALL');
    expect(received.reached.FEE_PAID).toBe(true);
    expect(received.reached.CONTENT_UPLOADED).toBe(false);
    const own = classifyFunnelDeal(input({ status: 'PRODUCT_RECEIVED' }), 'BARTER_PRODUCTS');
    expect(own.reached.PRODUCT_RECEIVED).toBe(true);
    expect(own.reached.FEE_PAID).toBe(true);
    expect(own.reached.CONTENT_UPLOADED).toBe(false);
    const completed = classifyFunnelDeal(input({ status: 'COMPLETED' }), 'BARTER_LOCATION');
    expect(completed.reached.APPROVED).toBe(true);
  });
});

/** A products deal with the fee paid and a creator, hidden or not. */
async function productsWorld() {
  const brand = await brandWithBilling();
  const creator = await creatorWithPayout();
  const deal = (
    status: Parameters<typeof insertBarterDeal>[2],
    over: Partial<Parameters<typeof insertBarterDeal>[4]> = {},
  ) =>
    insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', status, 0, {
      creatorId: creator.user.id,
      commissionPaidAt: ago(3),
      ...over,
    });
  const shipment = (
    dealId: string,
    over: Partial<typeof dealShipments.$inferInsert> & { recordedAt: Date },
  ) =>
    db.insert(dealShipments).values({
      dealId,
      courierName: 'Delhivery',
      trackingId: `DL-${Math.round(Math.random() * 1e6)}`,
      recordedBy: brand.user.id,
      ...over,
    });
  const refused = (recordedAt: Date, disputedAt: Date) => ({
    recordedAt,
    disputedAt,
    disputeReason: 'It did not arrive',
  });
  const productReturn = (
    dealId: string,
    over: Partial<typeof dealReturns.$inferInsert> & { recordedAt: Date },
  ) =>
    db.insert(dealReturns).values({
      dealId,
      courierName: 'BlueDart',
      trackingId: `BD-${Math.round(Math.random() * 1e6)}`,
      recordedBy: creator.user.id,
      ...over,
    });
  return { brand, creator, deal, shipment, refused, productReturn };
}

type AlertItem = { type: string; count: number; amountPaise: number | null; dealIds: string[] };
const alertItem = (items: AlertItem[], type: string) => items.find((i) => i.type === type);
const BARTER_TYPES = [
  'SHIPPING_OVERDUE',
  'PRODUCTS_NOT_RECEIVED',
  'RETURNS_NOT_RECEIVED',
  'ADDRESS_MISSING',
];

describe('the four barter alerts in the attention list and in health', () => {
  it('are not listed when there is nothing to say', async () => {
    const w = await productsWorld();
    // A fresh address-less deal inside 24 hours, and a shipped one, are no problem.
    await w.deal('COMMISSION_PAID', { commissionPaidAt: new Date(NOW.getTime() - 23 * HOUR) });
    const attention = (await get('/api/owner/attention')).body;
    for (const type of BARTER_TYPES) expect(alertItem(attention.items, type), type).toBeUndefined();
    const health = (await get('/api/owner/health')).body;
    for (const section of [
      'shippingOverdue',
      'productsNotReceived',
      'returnsNotReceived',
      'addressMissing',
    ]) {
      expect(health[section], section).toEqual({ total: 0, rows: [] });
    }
  });

  async function fullWorld() {
    const w = await productsWorld();
    // Shipping overdue: the ship-by day (7 October) is over, nothing was shipped or is on its way.
    const overdue = await w.deal('COMMISSION_PAID', { shipByDate: '2026-10-07' });
    // Not overdue: a shipment waits for the creator, or the ship-by day is not over.
    const shippedInTime = await w.deal('COMMISSION_PAID', { shipByDate: '2026-10-07' });
    await w.shipment(shippedInTime.id, { recordedAt: ago(1) });
    await w.deal('COMMISSION_PAID', { shipByDate: '2026-10-09' });
    // Products not received: the creator refused the latest shipment.
    const refusedOne = await w.deal('COMMISSION_PAID', { shipByDate: '2026-10-20' });
    await w.shipment(refusedOne.id, w.refused(ago(3), ago(2)));
    // Refused, then replaced by a newer shipment: no longer an alert.
    const replaced = await w.deal('COMMISSION_PAID', { shipByDate: '2026-10-20' });
    await w.shipment(replaced.id, w.refused(ago(4), ago(3)));
    await w.shipment(replaced.id, { recordedAt: ago(1) });
    // Returns not received: the brand refused the latest return.
    const returnRefused = await w.deal('APPROVED', { productDisposition: 'RETURN' });
    await w.productReturn(returnRefused.id, w.refused(ago(3), ago(2)));
    const returnReplaced = await w.deal('APPROVED', { productDisposition: 'RETURN' });
    await w.productReturn(returnReplaced.id, w.refused(ago(5), ago(4)));
    await w.productReturn(returnReplaced.id, { recordedAt: ago(1) });
    // Address missing: the fee was paid more than 24 hours ago and no address was entered.
    const noAddress = await w.deal('COMMISSION_PAID', { commissionPaidAt: ago(2) });
    return { w, overdue, refusedOne, returnRefused, noAddress };
  }

  it('list the deals they cover, in the attention list', async () => {
    const { overdue, refusedOne, returnRefused, noAddress } = await fullWorld();
    const { body } = await get('/api/owner/attention');
    expect(body.kind).toBe('ALL');
    const ids = (type: string) => alertItem(body.items, type)!.dealIds;
    // Every deal here has no address, so each also counts as address missing.
    expect(ids('SHIPPING_OVERDUE')).toEqual([overdue.id]);
    expect(ids('PRODUCTS_NOT_RECEIVED')).toEqual([refusedOne.id]);
    expect(ids('RETURNS_NOT_RECEIVED')).toEqual([returnRefused.id]);
    expect(ids('ADDRESS_MISSING')).toContain(noAddress.id);
    for (const type of BARTER_TYPES) {
      const found = alertItem(body.items, type)!;
      expect(found.amountPaise, type).toBeNull();
      expect(found.count, type).toBeGreaterThan(0);
      expect(found.count, type).toBe(found.dealIds.length);
    }
    expect(alertItem(body.items, 'SHIPPING_OVERDUE')!.count).toBe(1);
    expect(alertItem(body.items, 'PRODUCTS_NOT_RECEIVED')!.count).toBe(1);
    expect(alertItem(body.items, 'RETURNS_NOT_RECEIVED')!.count).toBe(1);
  });

  it('are sections with a total and rows in health, each row naming the deal and when it started', async () => {
    const { w, overdue, refusedOne, returnRefused, noAddress } = await fullWorld();
    const { body } = await get('/api/owner/health');
    const row = (section: { rows: Array<{ dealId: string }> }, id: string) =>
      section.rows.find((r) => r.dealId === id)!;
    expect(body.shippingOverdue.total).toBe(1);
    expect(row(body.shippingOverdue, overdue.id)).toEqual({
      dealId: overdue.id,
      shortId: overdue.shortId,
      title: overdue.title,
      brandUsername: w.brand.user.username,
      creatorUsername: w.creator.user.username,
      // The ship-by day ends at 23:59:59 India Standard Time on 7 October.
      startedAt: '2026-10-07T18:29:59.000Z',
    });
    expect(body.productsNotReceived.total).toBe(1);
    expect(row(body.productsNotReceived, refusedOne.id).startedAt).toBe(ago(2).toISOString());
    expect(body.returnsNotReceived.total).toBe(1);
    expect(row(body.returnsNotReceived, returnRefused.id).startedAt).toBe(ago(2).toISOString());
    expect(row(body.addressMissing, noAddress.id).startedAt).toBe(
      new Date(ago(2).getTime() + 24 * HOUR).toISOString(),
    );
    // Rows hold nothing but these six fields: never an address, not even masked.
    for (const section of [
      body.shippingOverdue,
      body.productsNotReceived,
      body.returnsNotReceived,
      body.addressMissing,
    ]) {
      for (const r of section.rows) {
        expect(Object.keys(r).sort()).toEqual(
          ['brandUsername', 'creatorUsername', 'dealId', 'shortId', 'startedAt', 'title'].sort(),
        );
      }
    }
  });

  it('use the shared shipping overdue rule: a shipment waiting or received is never overdue', async () => {
    const w = await productsWorld();
    const waiting = await w.deal('COMMISSION_PAID', { shipByDate: '2026-10-01' });
    await w.shipment(waiting.id, { recordedAt: ago(5) });
    const refusedThenNothing = await w.deal('COMMISSION_PAID', { shipByDate: '2026-10-01' });
    await w.shipment(refusedThenNothing.id, w.refused(ago(5), ago(4)));
    const { items } = (await get('/api/owner/attention')).body;
    // A refused shipment is not standing, so the deal is overdue and also "not received".
    expect(alertItem(items, 'SHIPPING_OVERDUE')!.dealIds).toEqual([refusedThenNothing.id]);
  });

  it('leave out hidden deals, and deals that already ended', async () => {
    const w = await productsWorld();
    const hidden = await w.deal('COMMISSION_PAID', { shipByDate: '2026-10-01' });
    await w.shipment(hidden.id, w.refused(ago(5), ago(4)));
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
    const cancelled = await w.deal('CANCELLED', { shipByDate: '2026-10-01' });
    await w.shipment(cancelled.id, w.refused(ago(5), ago(4)));
    const completed = await w.deal('COMPLETED', { productDisposition: 'RETURN' });
    await w.productReturn(completed.id, w.refused(ago(5), ago(4)));
    const attention = (await get('/api/owner/attention')).body;
    for (const type of BARTER_TYPES) expect(alertItem(attention.items, type), type).toBeUndefined();
    const health = (await get('/api/owner/health')).body;
    expect(health.shippingOverdue.total).toBe(0);
    expect(health.productsNotReceived.total).toBe(0);
    expect(health.returnsNotReceived.total).toBe(0);
    expect(health.addressMissing.total).toBe(0);
  });

  it('follow the kind: only a products filter or ALL shows them', async () => {
    await fullWorld();
    for (const kind of ['PAID', 'BARTER_LOCATION']) {
      const attention = (await get(`/api/owner/attention?kind=${kind}`)).body;
      for (const type of BARTER_TYPES)
        expect(alertItem(attention.items, type), type).toBeUndefined();
      const health = (await get(`/api/owner/health?kind=${kind}`)).body;
      expect(health.shippingOverdue.total).toBe(0);
      expect(health.productsNotReceived.total).toBe(0);
    }
    const products = (await get('/api/owner/attention?kind=BARTER_PRODUCTS')).body;
    for (const type of BARTER_TYPES) expect(alertItem(products.items, type), type).toBeDefined();
  });

  it('keeps the barter alerts right now, whatever the health range is', async () => {
    await fullWorld();
    const lastYear = (await get('/api/owner/health?from=2025-01-01&to=2025-01-31')).body;
    expect(lastYear.shippingOverdue.total).toBe(1);
    expect(lastYear.addressMissing.total).toBeGreaterThan(0);
  });
});

describe('attention and health for the other items follow the kind', () => {
  it('narrows open disputes and failed fee payments, and never the emails with no deal', async () => {
    const w = await mixedWorld();
    await db.insert(disputes).values([
      { dealId: w.p2.id, raisedById: w.brand.user.id, subject: 'Paid', description: 'x' },
      { dealId: w.l2.id, raisedById: w.brand.user.id, subject: 'Location', description: 'x' },
    ]);
    await db.insert(emailLog).values({
      toEmail: 'someone@example.com',
      template: 'DEAL_CONFIRMED',
      subject: 'Subject',
      bodyText: 'Body',
      status: 'FAILED',
      createdAt: ago(1),
    });
    const disputesOf = async (kind: Kind) =>
      (await get(`/api/owner/health?kind=${kind}`)).body.openDisputes.total;
    expect(await disputesOf('ALL')).toBe(2);
    expect(await disputesOf('PAID')).toBe(1);
    expect(await disputesOf('BARTER_LOCATION')).toBe(1);
    expect(await disputesOf('BARTER_PRODUCTS')).toBe(0);
    for (const kind of KINDS) {
      const health = (await get(`/api/owner/health?kind=${kind}`)).body;
      expect(health.failedEmails.total, kind).toBe(1);
      const attention = (await get(`/api/owner/attention?kind=${kind}`)).body;
      expect(attention.items.find((i: AlertItem) => i.type === 'FAILED_EMAILS')!.count, kind).toBe(
        1,
      );
    }
    const dispute = (kind: Kind) =>
      get(`/api/owner/attention?kind=${kind}`).then((r) =>
        r.body.items.find((i: AlertItem) => i.type === 'OPEN_DISPUTES'),
      );
    expect((await dispute('ALL')).count).toBe(2);
    expect((await dispute('PAID')).dealIds).toEqual([w.p2.id]);
    expect(await dispute('BARTER_PRODUCTS')).toBeUndefined();
  });

  it('lists money owed to creators for one kind at a time', async () => {
    const w = await mixedWorld();
    const owed = async (kind: Kind) =>
      (await get(`/api/owner/attention?kind=${kind}`)).body.items.filter(
        (i: { type: string }) => i.type === 'OWED_TO_CREATORS',
      ) as AlertItem[];
    const ids = async (kind: Kind) => (await owed(kind)).flatMap((i) => i.dealIds).sort();
    expect(await ids('PAID')).toEqual([w.p2.id]);
    expect(await ids('BARTER_LOCATION')).toEqual([w.l2.id]);
    expect(await ids('BARTER_PRODUCTS')).toEqual([w.x2.id]);
    expect(await ids('ALL')).toEqual([w.p2.id, w.l2.id, w.x2.id].sort());
  });
});

describe('no owner response ever holds an address, a phone number or a UPI ID', () => {
  const ADDRESS = {
    recipientName: 'Zebunisa Quillfeather',
    addressLine1: '77 Marigold Lantern Road',
    addressLine2: 'Opposite the Silver Pigeon Kiosk',
    city: 'Mysuru',
    state: 'Karnataka',
    pinCode: '560078',
    mobile: '9876501234',
    consent: true,
  };

  it('fails if a street, a PIN code, a phone number, a recipient name or a full UPI ID appears', async () => {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout();
    const deal = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', 'COMMISSION_PAID', 500, {
      creatorId: creator.user.id,
      commissionPaidAt: ago(3),
    });
    const saved = await http(app).send(
      'put',
      `/api/deals/${deal.id}/shipping-address`,
      creator.cookie,
      ADDRESS,
    );
    expect(saved.status).toBe(200);
    // The deal is also overdue and its address is unknown to every alert; give it a refused
    // shipment, a record of payment to the full UPI ID, and a failed email that names the deal.
    await db.insert(dealShipments).values({
      dealId: deal.id,
      courierName: 'Delhivery',
      trackingId: 'DL-555',
      recordedBy: brand.user.id,
      recordedAt: ago(2),
      disputedAt: ago(1),
      disputeReason: 'It did not arrive',
    });
    await db.insert(emailLog).values({
      dealId: deal.id,
      toEmail: 'someone@example.com',
      template: 'DEAL_CONFIRMED',
      subject: 'Subject',
      bodyText: 'Body',
      status: 'FAILED',
      createdAt: ago(1),
    });
    await db.insert(directPayments).values({
      dealId: deal.id,
      stage: 'FINAL',
      amountPaise: 50_000,
      reference: 'REF123456',
      paidToVpa: creator.user.payoutVpa!,
      recordedBy: brand.user.id,
    });
    const vpa = creator.user.payoutVpa!;
    expect(vpa).toContain('@');

    const paths = [
      '/api/owner/summary',
      '/api/owner/deals',
      `/api/owner/deals/${deal.id}`,
      '/api/owner/funnel',
      '/api/owner/in-progress',
      '/api/owner/attention',
      '/api/owner/health',
      '/api/owner/leaderboards',
      '/api/owner/creators',
      '/api/owner/brands',
      '/api/owner/users/summary',
      '/api/owner/export/deals',
      '/api/owner/export/months',
      '/api/owner/export/creators',
      '/api/owner/export/brands',
    ];
    const secrets = [
      'Marigold',
      'Lantern',
      'Silver Pigeon',
      '560078',
      '9876501234',
      'Zebunisa',
      'Quillfeather',
      vpa,
      vpa.split('@')[0]!,
    ];
    for (const path of paths) {
      for (const kind of KINDS) {
        if (path === '/api/owner/users/summary' && kind !== 'ALL') continue;
        // A deal of another kind is a 404 by design.
        if (path.includes('/deals/') && (kind === 'PAID' || kind === 'BARTER_LOCATION')) continue;
        const res = await get(
          `${path}${path.includes('?') ? '&' : '?'}${kind === 'ALL' ? '' : `kind=${kind}`}`,
        );
        expect(res.status, `${path} ${kind}`).toBe(200);
        const text = JSON.stringify(res.body) + res.text;
        for (const secret of secrets) {
          expect(text, `${path} ${kind} must not hold ${secret}`).not.toContain(secret);
        }
      }
    }
    // Attention and health name the deal but not even the city and state.
    for (const path of ['/api/owner/attention', '/api/owner/health']) {
      const text = (await get(path)).text;
      expect(text, path).not.toContain('Mysuru');
      expect(text, path).not.toContain('Karnataka');
    }
    // The deal page shows only initials, city and state.
    const detail = await get(`/api/owner/deals/${deal.id}`);
    expect(detail.body.shippingAddress).toEqual({
      entered: true,
      masked: { recipientInitials: expect.any(String), city: 'Mysuru', state: 'Karnataka' },
    });
  });
});
