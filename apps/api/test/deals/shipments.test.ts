import {
  ADDRESS_LOCKED_BY_SHIPMENT,
  NO_ADDRESS_TO_SHIP_TO,
  NO_SHIPMENT_TO_CONFIRM,
  SHIPMENT_ALREADY_DECIDED,
  SHIPMENT_DEAL_CHANGED,
  SHIPMENT_NOT_ALLOWED_NOW,
  SHIPMENT_NOT_NEEDED,
  SHIPMENT_WAITING_FOR_CREATOR,
  type DealStatus,
} from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { dealEvents, dealShipments, deals } from '../../src/db/schema/index.js';
import { contentOverdueJob } from '../../src/jobs/contentOverdue.js';
import { shippingOverdueReminderJob } from '../../src/jobs/shippingOverdueReminder.js';
import { setRealtime } from '../../src/realtime/emitter.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import {
  NOW,
  brandWithBilling,
  creatorWithPayout,
  http,
  insertBarterDeal,
  sentEmails,
} from '../helpers/deals.js';
import { DAY, jobCtx } from '../jobs/helpers.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv();
let clock = NOW;
const api = http(createApp(env, { now: () => clock }));

beforeAll(resetDb);
beforeEach(async () => {
  await truncateAll();
  clock = NOW;
});
afterEach(() => setRealtime(null));
afterAll(closeDb);

const ADDRESS = {
  recipientName: 'Zebunisa Quillfeather',
  addressLine1: '77 Marigold Lantern Road',
  city: 'Mysuru',
  state: 'Karnataka',
  pinCode: '560078',
  mobile: '9876501234',
  consent: true,
};
const PARCEL = { courierName: 'Delhivery', trackingId: 'DL-12345/AB' };

/** A products deal with the fee paid. The address is saved unless `address` is false. */
async function setup({ address = true } = {}) {
  const brand = await brandWithBilling();
  const creator = await creatorWithPayout();
  const deal = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', 'COMMISSION_PAID', 0, {
    creatorId: creator.user.id,
    commissionPaidAt: NOW,
  });
  if (address) {
    const res = await api.send(
      'put',
      `/api/deals/${deal.id}/shipping-address`,
      creator.cookie,
      ADDRESS,
    );
    expect(res.status).toBe(200);
  }
  return { brand, creator, deal };
}

const ship = (cookie: string | undefined, dealId: string, body: object = PARCEL) =>
  api.send('post', `/api/deals/${dealId}/shipments`, cookie, body);
const receive = (cookie: string | undefined, id: string) =>
  api.send('post', `/api/shipments/${id}/received`, cookie);
const refuse = (cookie: string | undefined, id: string, reason = 'The box was empty') =>
  api.send('post', `/api/shipments/${id}/not-received`, cookie, { reason });

async function shipped() {
  const parties = await setup();
  const res = await ship(parties.brand.cookie, parties.deal.id);
  expect(res.status).toBe(201);
  return { ...parties, shipmentId: res.body.shipment.id as string };
}

const detail = async (cookie: string, id: string) =>
  (await api.get(`/api/deals/${id}`, cookie)).body.deal;
const mine = async (cookie: string) => (await api.get('/api/deals/mine', cookie)).body.items[0];
const action = (body: { allowedActions: { action: string }[] }, name: string) =>
  body.allowedActions.find((a) => a.action === name);
const dealRow = async (id: string) => (await db.select().from(deals).where(eq(deals.id, id)))[0]!;
const rows = () => db.select().from(dealShipments);
const setStatus = (id: string, status: DealStatus) =>
  db.update(deals).set({ status }).where(eq(deals.id, id));

describe('the full path', () => {
  it('records, confirms and starts the content days', async () => {
    const emitted: { event: string }[] = [];
    setRealtime({ emit: (_room, event) => emitted.push({ event }) });
    const { brand, creator, deal } = await setup();

    expect(action(await detail(brand.cookie, deal.id), 'SHIP_PRODUCTS')).toMatchObject({
      enabled: true,
    });
    expect(
      action(await detail(creator.cookie, deal.id), 'CONFIRM_PRODUCTS_RECEIVED'),
    ).toMatchObject({ enabled: false, reason: NO_SHIPMENT_TO_CONFIRM });
    expect(await mine(brand.cookie)).toMatchObject({ nextStep: 'SHIP_PRODUCTS', yourTurn: true });

    emitted.length = 0;
    const recorded = await ship(brand.cookie, deal.id);
    expect(recorded.status).toBe(201);
    expect(recorded.body.shipment).toMatchObject({ ...PARCEL, status: 'AWAITING_CONFIRMATION' });
    expect((await dealRow(deal.id)).status).toBe('COMMISSION_PAID');
    expect(emitted.map((e) => e.event)).toContain('deal:updated');

    const [onTheWay] = await sentEmails('PRODUCTS_SHIPPED');
    expect(onTheWay).toMatchObject({ toEmail: creator.user.email });
    expect(onTheWay?.subject).toContain('Your products are on the way');
    expect(onTheWay?.bodyText).toContain('Delhivery');
    expect(onTheWay?.bodyText).toContain('DL-12345/AB');
    expect(onTheWay?.bodyText).not.toContain('Marigold');

    expect(action(await detail(brand.cookie, deal.id), 'SHIP_PRODUCTS')).toMatchObject({
      enabled: false,
      reason: SHIPMENT_WAITING_FOR_CREATOR,
    });
    const waiting = await detail(creator.cookie, deal.id);
    expect(action(waiting, 'CONFIRM_PRODUCTS_RECEIVED')).toMatchObject({ enabled: true });
    expect(action(waiting, 'CHANGE_ADDRESS')).toMatchObject({
      enabled: false,
      reason: ADDRESS_LOCKED_BY_SHIPMENT,
    });
    expect(await mine(creator.cookie)).toMatchObject({
      nextStep: 'CONFIRM_PRODUCTS_RECEIVED',
      yourTurn: true,
    });

    clock = new Date(NOW.getTime() + 2 * DAY);
    const res = await receive(creator.cookie, recorded.body.shipment.id);
    expect(res.status).toBe(200);
    expect(res.body.shipment).toMatchObject({
      status: 'RECEIVED',
      receivedAt: clock.toISOString(),
    });
    expect(res.body.deal.status).toBe('PRODUCT_RECEIVED');
    expect(res.body.deal.productReceivedAt).toBe(clock.toISOString());
    expect(action(res.body.deal, 'UPLOAD_CONTENT')).toMatchObject({ enabled: true });
    expect(await dealRow(deal.id)).toMatchObject({
      status: 'PRODUCT_RECEIVED',
      productReceivedAt: clock,
      // 11 October 2026 in India plus 14 days.
      contentUploadDeadline: '2026-10-25',
    });
    expect((await rows())[0]).toMatchObject({ receivedBy: creator.user.id });
    expect(await mine(creator.cookie)).toMatchObject({
      nextStep: 'UPLOAD_CONTENT',
      yourTurn: true,
    });
    const [arrived] = await sentEmails('PRODUCTS_RECEIVED');
    expect(arrived).toMatchObject({ toEmail: brand.user.email });
    expect(arrived?.bodyText).toContain('25 Oct 2026');

    const history = (await api.get(`/api/deals/${deal.id}/events`, brand.cookie)).body.items;
    expect(history.map((e: { kind: string }) => e.kind)).toContain('SHIPMENT_RECORDED');
  });
});

describe('not received', () => {
  it('keeps the deal, tells everyone and takes a new shipment', async () => {
    const { brand, creator, deal, shipmentId } = await shipped();
    const res = await refuse(creator.cookie, shipmentId);
    expect(res.status).toBe(200);
    expect(res.body.shipment).toMatchObject({
      status: 'NOT_RECEIVED',
      disputeReason: 'The box was empty',
    });
    expect((await dealRow(deal.id)).status).toBe('COMMISSION_PAID');

    const events = await db.select().from(dealEvents).where(eq(dealEvents.dealId, deal.id));
    expect(
      events.find((e) => (e.metadata as { kind?: string }).kind === 'SHIPMENT_NOT_RECEIVED'),
    ).toMatchObject({ note: 'The box was empty', actorId: creator.user.id });

    const mails = await sentEmails('PRODUCTS_NOT_RECEIVED');
    expect(mails.map((m) => m.toEmail).sort()).toEqual(
      [brand.user.email, creator.user.email].sort(),
    );
    expect(mails[0]?.bodyText).toContain('The box was empty');
    const alerts = await sentEmails('ADMIN_ALERT');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ toEmail: env.DISPUTE_EMAIL });
    expect(alerts[0]?.bodyText).toContain(deal.shortId);

    expect(await mine(brand.cookie)).toMatchObject({ nextStep: 'SHIP_PRODUCTS', yourTurn: true });
    const again = await ship(brand.cookie, deal.id, { ...PARCEL, trackingId: 'DL-NEW-1' });
    expect(again.status).toBe(201);
    expect((await receive(creator.cookie, again.body.shipment.id)).status).toBe(200);

    const body = await detail(brand.cookie, deal.id);
    expect(body.shipments.map((s: { status: string }) => s.status)).toEqual([
      'NOT_RECEIVED',
      'RECEIVED',
    ]);
  });

  it('needs a reason, and a decided shipment cannot be decided again', async () => {
    const { creator, shipmentId } = await shipped();
    expect((await refuse(creator.cookie, shipmentId, '   ')).status).toBe(400);
    expect((await refuse(creator.cookie, shipmentId)).status).toBe(200);
    for (const res of [
      await receive(creator.cookie, shipmentId),
      await refuse(creator.cookie, shipmentId, 'Something else'),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(SHIPMENT_ALREADY_DECIDED);
    }
    expect((await rows())[0]).toMatchObject({ disputeReason: 'The box was empty' });
  });
});

describe('two at once', () => {
  it('one "received" wins', async () => {
    const { creator, deal, shipmentId } = await shipped();
    const results = await Promise.all([
      receive(creator.cookie, shipmentId),
      receive(creator.cookie, shipmentId),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await sentEmails('PRODUCTS_RECEIVED')).toHaveLength(1);
    const events = await db.select().from(dealEvents).where(eq(dealEvents.dealId, deal.id));
    expect(events.filter((e) => e.toStatus === 'PRODUCT_RECEIVED')).toHaveLength(1);
  });

  it('"received" and "not received" cannot both happen', async () => {
    const { creator, deal, shipmentId } = await shipped();
    const results = await Promise.all([
      receive(creator.cookie, shipmentId),
      refuse(creator.cookie, shipmentId),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const [row] = await rows();
    expect(row!.receivedAt === null).not.toBe(row!.disputedAt === null);
    expect((await dealRow(deal.id)).status).toBe(
      row!.receivedAt ? 'PRODUCT_RECEIVED' : 'COMMISSION_PAID',
    );
  });

  it('one record wins', async () => {
    const { brand, deal } = await setup();
    const results = await Promise.all([ship(brand.cookie, deal.id), ship(brand.cookie, deal.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await rows()).toHaveLength(1);
    expect(await sentEmails('PRODUCTS_SHIPPED')).toHaveLength(1);
  });
});

describe('when a shipment cannot be recorded or decided', () => {
  it('needs a saved address', async () => {
    const { brand, deal } = await setup({ address: false });
    const res = await ship(brand.cookie, deal.id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(NO_ADDRESS_TO_SHIP_TO);
    expect(action(await detail(brand.cookie, deal.id), 'SHIP_PRODUCTS')).toMatchObject({
      enabled: false,
      reason: NO_ADDRESS_TO_SHIP_TO,
    });
    expect(await rows()).toHaveLength(0);
  });

  it('is only for a products deal', async () => {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout();
    const deal = await insertBarterDeal(brand.user.id, 'BARTER_LOCATION', 'COMMISSION_PAID', 0, {
      creatorId: creator.user.id,
    });
    const res = await ship(brand.cookie, deal.id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(SHIPMENT_NOT_NEEDED);
    expect(await detail(brand.cookie, deal.id)).not.toHaveProperty('shipments');
  });

  it('is only while the fee is paid', async () => {
    const { brand, deal } = await setup();
    for (const status of ['CONFIRMED', 'PRODUCT_RECEIVED', 'CANCELLED'] as const) {
      await setStatus(deal.id, status);
      const res = await ship(brand.cookie, deal.id);
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(SHIPMENT_NOT_ALLOWED_NOW);
    }
    expect(await rows()).toHaveLength(0);
  });

  it('leaves the shipment of a cancelled deal alone', async () => {
    const { creator, deal, shipmentId } = await shipped();
    await setStatus(deal.id, 'CANCELLED');
    for (const res of [
      await receive(creator.cookie, shipmentId),
      await refuse(creator.cookie, shipmentId),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(SHIPMENT_DEAL_CHANGED);
    }
    expect((await rows())[0]).toMatchObject({ receivedAt: null, disputedAt: null });
    expect((await dealRow(deal.id)).status).toBe('CANCELLED');
  });

  it('rejects a bad courier, tracking ID or extra field', async () => {
    const { brand, deal } = await setup();
    for (const body of [
      { courierName: 'D', trackingId: 'DL-1234' },
      { courierName: 'Delhivery', trackingId: 'abc' },
      { ...PARCEL, status: 'RECEIVED' },
    ]) {
      expect((await ship(brand.cookie, deal.id, body)).status).toBe(400);
    }
    expect(await rows()).toHaveLength(0);
  });
});

describe('authorization', () => {
  it('lets only the deal brand record', async () => {
    const { creator, deal } = await setup();
    const otherBrand = await brandWithBilling();
    const admin = await adminUser();
    expect((await ship(undefined, deal.id)).status).toBe(401);
    expect((await ship(creator.cookie, deal.id)).status).toBe(403);
    expect((await ship(otherBrand.cookie, deal.id)).status).toBe(404);
    expect((await ship(admin.cookie, deal.id)).status).not.toBe(201);
    expect((await ship(otherBrand.cookie, 'not-an-id')).status).toBe(404);
    expect(await rows()).toHaveLength(0);
  });

  it('lets only the confirmed creator decide', async () => {
    const { brand, shipmentId } = await shipped();
    const otherCreator = await creatorWithPayout();
    for (const decide of [receive, (c?: string, id = shipmentId) => refuse(c, id)]) {
      expect((await decide(undefined, shipmentId)).status).toBe(401);
      expect((await decide(brand.cookie, shipmentId)).status).toBe(403);
      expect((await decide(otherCreator.cookie, shipmentId)).status).toBe(404);
    }
    expect((await receive(otherCreator.cookie, 'not-an-id')).status).toBe(404);
    expect((await rows())[0]).toMatchObject({ receivedAt: null, disputedAt: null });
  });

  it('shows shipments to the two parties and admins only', async () => {
    const { brand, creator, deal } = await shipped();
    const admin = await adminUser();
    for (const cookie of [brand.cookie, creator.cookie, admin.cookie]) {
      expect((await detail(cookie, deal.id)).shipments).toHaveLength(1);
    }
    const adminDetail = await api.get(`/api/admin/deals/${deal.id}`, admin.cookie);
    expect(adminDetail.body.deal.shipments[0]).toMatchObject(PARCEL);
    const stranger = await creatorWithPayout();
    expect((await api.get(`/api/deals/${deal.id}`, stranger.cookie)).status).toBe(404);
  });

  it('limits records to 10 an hour per brand', async () => {
    const { brand, deal } = await setup();
    for (let i = 0; i < 10; i++) await ship(brand.cookie, deal.id);
    const limited = await ship(brand.cookie, deal.id);
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('limits decisions to 20 an hour per creator', async () => {
    const { creator, shipmentId } = await shipped();
    for (let i = 0; i < 20; i++) await receive(creator.cookie, shipmentId);
    const limited = await refuse(creator.cookie, shipmentId);
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
  });
});

describe('overdue shipping', () => {
  // The address is saved on 9 October with 5 days to ship: the date is 14 October, India time.
  const LAST_MINUTE = new Date('2026-10-14T18:29:00Z');
  const AFTER = new Date('2026-10-14T18:31:00Z');

  const flags = async (cookie: string, dealId: string) => {
    const admin = await adminUser();
    const list = (await api.get('/api/admin/deals', admin.cookie)).body.items;
    return [
      (await detail(cookie, dealId)).shippingOverdue,
      list.find((d: { id: string }) => d.id === dealId).shippingOverdue,
    ];
  };

  it('starts after the ship-by date, stops while a shipment waits and returns if it is refused', async () => {
    const { brand, creator, deal } = await setup();
    clock = LAST_MINUTE;
    expect(await flags(brand.cookie, deal.id)).toEqual([false, false]);
    clock = AFTER;
    expect(await flags(brand.cookie, deal.id)).toEqual([true, true]);

    const res = await ship(brand.cookie, deal.id);
    expect(await flags(brand.cookie, deal.id)).toEqual([false, false]);
    await refuse(creator.cookie, res.body.shipment.id);
    expect(await flags(brand.cookie, deal.id)).toEqual([true, true]);
  });

  const remind = (at: Date) => shippingOverdueReminderJob.run(jobCtx(at));

  it('reminds the brand once a day while it lasts', async () => {
    const { brand, deal } = await setup();
    expect(await remind(LAST_MINUTE)).toMatchObject({ selected: 0 });

    const first = new Date('2026-10-15T04:30:00Z');
    expect(await remind(first)).toMatchObject({ selected: 1, sent: 1 });
    expect(await remind(first)).toMatchObject({ selected: 1, alreadySent: 1 });
    expect(await remind(new Date(first.getTime() + DAY))).toMatchObject({ sent: 1 });

    const mails = await sentEmails('SHIPPING_OVERDUE_REMINDER');
    expect(mails).toHaveLength(2);
    expect(mails[0]).toMatchObject({ toEmail: brand.user.email, dealId: deal.id });
    expect(mails[0]?.bodyText).toContain('14 Oct 2026');

    clock = new Date(first.getTime() + DAY);
    await ship(brand.cookie, deal.id);
    expect(await remind(new Date(first.getTime() + 2 * DAY))).toMatchObject({ selected: 0 });
  });

  it('does not remind about a cancelled deal or one with no address', async () => {
    const cancelled = await setup();
    await setStatus(cancelled.deal.id, 'CANCELLED');
    await setup({ address: false });
    expect(await remind(new Date('2026-11-01T04:30:00Z'))).toMatchObject({ selected: 0 });
  });
});

describe('after the products arrive', () => {
  it('the content-overdue job covers the new deadline', async () => {
    const { creator, shipmentId } = await shipped();
    await receive(creator.cookie, shipmentId);
    // The content is due by 23 October: 9 October plus 14 days. The job runs at 23:59 India time
    // and counts a deadline that falls that day.
    await contentOverdueJob.run(jobCtx(new Date('2026-10-22T18:29:00Z')));
    expect(await sentEmails('CONTENT_OVERDUE')).toHaveLength(0);
    await contentOverdueJob.run(jobCtx(new Date('2026-10-23T18:29:00Z')));
    expect(await sentEmails('CONTENT_OVERDUE')).toHaveLength(2);
  });
});
