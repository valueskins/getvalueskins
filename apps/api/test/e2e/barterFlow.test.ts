import { computeBarterBreakdown } from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import { setupServer } from 'msw/node';
import type request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/client.js';
import { dealShippingAddresses } from '../../src/db/schema/index.js';
import { adpBlocks } from '../../src/documents/adpBlocks.js';
import { loadAdpData } from '../../src/documents/adpData.js';
import { renderAdp } from '../../src/documents/documents.service.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { NOW } from '../helpers/deals.js';
import { DRIVE_LINK } from '../helpers/lifecycle.js';
import { confirmPayment, recordPayment } from '../payments/fixture.js';
import { newOrdersState, ordersHandlers } from '../payments/razorpayOrdersMock.js';
import {
  CREATOR_VPA,
  e2eApp,
  emailsOfDeal,
  instagramHandlers,
  isPdf,
  openCheckout,
  payFeeByWebhook,
  putter,
  signInActors,
  type Actors,
} from './harness.js';

/**
 * Every barter path through the public endpoints only (docs/BARTER_PLAN.md): at a location with and
 * without money, products kept or returned with and without money, a shipment that never arrived,
 * and an admin cancel with and without an open dispute. The database is only read.
 */

const ctx = e2eApp();
const { app, env, call } = ctx;
const put = putter(app, env.WEB_ORIGIN);
const msw = setupServer(...instagramHandlers());
const razorpay = newOrdersState();
let actors: Actors;
let feeCounter = 0;

/** A whole flow is some twenty requests. */
const TIMEOUT = 30_000;

beforeAll(async () => {
  msw.listen({ onUnhandledRequest: 'bypass' });
  msw.use(...ordersHandlers(razorpay));
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  actors = await signInActors(ctx);
}, TIMEOUT);
afterAll(async () => {
  msw.close();
  await closeDb();
});

const ADDRESS = {
  recipientName: 'Asha Kulkarni',
  addressLine1: '14 Fake Lane, Test Colony',
  addressLine2: 'Near Sample Park',
  city: 'Nashik',
  state: 'Maharashtra',
  pinCode: '422001',
  mobile: '9876543210',
  consent: true,
};
/** The parts of the address only the deal's brand may ever read. */
const PRIVATE = [ADDRESS.recipientName, ADDRESS.addressLine1, ADDRESS.pinCode, ADDRESS.mobile];

const LOCATION = {
  kind: 'BARTER_LOCATION',
  title: 'Dinner for a reel',
  description: 'Come to the cafe and post a reel.',
  applicationDeadline: '2026-10-12',
  contentUploadDeadline: '2026-10-20',
  dealDeadline: '2026-10-25',
};

const products = (productDisposition: 'KEEP' | 'RETURN') => ({
  kind: 'BARTER_PRODUCTS',
  title: 'Face care reel',
  description: 'Unbox and post a reel.',
  applicationDeadline: '2026-10-12',
  products: [
    { name: 'Face wash', quantity: 1 },
    { name: 'Serum', quantity: 2 },
  ],
  productValueRupees: 3000,
  productDisposition,
  courierPartner: 'Delhivery',
  shipWithinDays: 5,
  contentDueDays: 14,
});

function ok(res: request.Response, status = 200) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res.body;
}

const brandPost = (path: string, body: object = {}) =>
  call.send('post', path, actors.brand.cookie, body);
const creatorPost = (path: string, body: object = {}) =>
  call.send('post', path, actors.creator.cookie, body);
const adminPost = (path: string, body: object = {}) =>
  call.send('post', path, actors.admin.cookie, body);

const dealOf = async (id: string, cookie = actors.brand.cookie) =>
  ok(await call.get(`/api/deals/${id}`, cookie)).deal;
const statusOf = async (id: string) => (await dealOf(id)).status as string;

/** Posted, applied to, confirmed and the fee paid by signed webhook. */
async function feePaid(terms: object, moneyRupees = 0) {
  const draft = ok(
    await brandPost('/api/deals', { ...terms, moneyRupees: moneyRupees || null }),
    201,
  ).deal;
  const id = draft.id as string;
  ok(await brandPost(`/api/deals/${id}/publish`, { guideAccepted: true }));
  const applied = ok(await creatorPost(`/api/deals/${id}/applications`), 201);
  ok(await brandPost(`/api/applications/${applied.application.id}/confirm`));
  const checkout = await openCheckout(call, actors.brand, id);
  expect(checkout.amountPaise).toBe(
    computeBarterBreakdown(moneyRupees * 100, 1800).commissionTotalPaise,
  );
  feeCounter += 1;
  await payFeeByWebhook(app, razorpay, checkout, `pay_barter_${feeCounter}`);
  expect(await statusOf(id)).toBe('COMMISSION_PAID');
  return id;
}

const giveAddress = async (id: string) =>
  ok(await put(`/api/deals/${id}/shipping-address`, actors.creator.cookie, ADDRESS));

const ship = async (id: string, trackingId = 'TRACK001') =>
  ok(await brandPost(`/api/deals/${id}/shipments`, { courierName: 'Delhivery', trackingId }), 201)
    .shipment.id as string;

async function receive(id: string) {
  await giveAddress(id);
  const shipmentId = await ship(id);
  ok(await creatorPost(`/api/shipments/${shipmentId}/received`));
  expect(await statusOf(id)).toBe('PRODUCT_RECEIVED');
}

async function uploadAndApprove(id: string) {
  ok(await creatorPost(`/api/deals/${id}/content`, { link: DRIVE_LINK }));
  ok(await brandPost(`/api/deals/${id}/approve`));
  return statusOf(id);
}

async function payMoney(id: string) {
  const recorded = ok(
    await recordPayment(
      call,
      { cookie: actors.brand.cookie, user: { id: actors.brand.userId } },
      id,
      'FINAL',
      `BARTER${(feeCounter += 1)}000001`,
    ),
    201,
  );
  ok(
    await confirmPayment(
      call,
      { cookie: actors.creator.cookie, user: { id: actors.creator.userId } },
      recorded.directPayment.id,
    ),
  );
}

async function recordReturn(id: string, trackingId = 'BACK0001') {
  return ok(
    await creatorPost(`/api/deals/${id}/returns`, { courierName: 'Blue Dart', trackingId }),
    201,
  ).productReturn.id as string;
}

const confirmReturn = async (returnId: string) =>
  ok(await brandPost(`/api/returns/${returnId}/confirm`));

const addressRow = async (id: string) =>
  (await db.select().from(dealShippingAddresses).where(eq(dealShippingAddresses.dealId, id)))[0]!;

/** The encrypted parts are gone; the city and state stay. */
async function expectAddressDeleted(id: string) {
  expect(await addressRow(id)).toMatchObject({
    recipientNameEncrypted: null,
    addressLine1Encrypted: null,
    addressLine2Encrypted: null,
    pinCodeEncrypted: null,
    mobileEncrypted: null,
    city: ADDRESS.city,
    state: ADDRESS.state,
  });
  const read = ok(await call.get(`/api/deals/${id}/shipping-address`, actors.brand.cookie));
  expect(read.address).toBeNull();
}

const recordText = async (id: string) => JSON.stringify(adpBlocks(await loadAdpData(id), NOW));

/** COMPLETED, with the deal record downloadable by both and the same when rendered again. */
async function expectCompleted(id: string) {
  expect(await statusOf(id)).toBe('COMPLETED');
  for (const cookie of [actors.brand.cookie, actors.creator.cookie]) {
    const res = await call.get(`/api/deals/${id}/documents/adp`, cookie);
    expect(res.status).toBe(200);
    expect(isPdf(res.body)).toBe(true);
  }
  const text = await recordText(id);
  expect(await recordText(id)).toBe(text);
  const [first, second] = [await renderAdp(id, NOW), await renderAdp(id, NOW)];
  expect(second.content.length).toBe(first.content.length);
  for (const secret of [...PRIVATE, CREATOR_VPA]) expect(text).not.toContain(secret);
  expect(text).not.toContain('Advance payment record');
  return text;
}

describe('barter at a location', () => {
  it(
    'without money: the approval completes the deal',
    async () => {
      const id = await feePaid(LOCATION);
      expect(await uploadAndApprove(id)).toBe('COMPLETED');
      const text = await expectCompleted(id);
      expect(text).toContain('Barter deal, At a location');
      expect(text).toContain('"label":"Money for the creator","value":"None"');
      expect(text).toContain('This deal has no money for the creator.');
      expect(text).not.toContain('Shipments');
      expect(text).not.toContain('city and state');
    },
    TIMEOUT,
  );

  it(
    'with money: the creator confirming the payment completes the deal',
    async () => {
      const id = await feePaid(LOCATION, 500);
      expect(await uploadAndApprove(id)).toBe('APPROVED');
      await payMoney(id);
      const text = await expectCompleted(id);
      expect(text).toContain('"label":"Money for the creator","value":"₹500.00"');
      expect(text).toContain('Payment record');
      expect(text).not.toContain('Final payment record');
    },
    TIMEOUT,
  );
});

describe('barter products', () => {
  it(
    'kept, without money',
    async () => {
      const id = await feePaid(products('KEEP'));
      await receive(id);
      expect(await uploadAndApprove(id)).toBe('COMPLETED');
      await expectAddressDeleted(id);
      const text = await expectCompleted(id);
      expect(text).toContain('Barter deal, Products shipped');
      expect(text).toContain('"label":"Total retail price of the products","value":"₹3,000.00"');
      expect(text).toContain('"label":"Keep or return","value":"Keep the products"');
      expect(text).toContain('"label":"Creator city and state","value":"Nashik, Maharashtra"');
      expect(text).toContain('Products shipped');
      expect(text).toContain('Products received (COMMISSION_PAID to PRODUCT_RECEIVED)');
      expect(text).toContain('TRACK001');
      expect(text).not.toContain('"Returns"');
    },
    TIMEOUT,
  );

  it(
    'kept, with money',
    async () => {
      const id = await feePaid(products('KEEP'), 500);
      await receive(id);
      expect(await uploadAndApprove(id)).toBe('APPROVED');
      await payMoney(id);
      await expectAddressDeleted(id);
      await expectCompleted(id);
    },
    TIMEOUT,
  );

  it(
    'returned, without money: the brand confirming the return completes the deal',
    async () => {
      const id = await feePaid(products('RETURN'));
      await receive(id);
      expect(await uploadAndApprove(id)).toBe('APPROVED');
      const first = await recordReturn(id);
      ok(await brandPost(`/api/returns/${first}/not-received`, { reason: 'Nothing came back' }));
      await confirmReturn(await recordReturn(id, 'BACK0002'));
      await expectAddressDeleted(id);
      const text = await expectCompleted(id);
      for (const words of [
        'Return recorded',
        'Return not received back',
        'Nothing came back',
        'Products returned (APPROVED to COMPLETED)',
        'BACK0001',
        'BACK0002',
      ]) {
        expect(text).toContain(words);
      }
    },
    TIMEOUT,
  );

  it.each([
    ['the money first, then the return', true],
    ['the return first, then the money', false],
  ])(
    'returned, with money: %s',
    async (_name, moneyFirst) => {
      const id = await feePaid(products('RETURN'), 500);
      await receive(id);
      expect(await uploadAndApprove(id)).toBe('APPROVED');
      const returnId = await recordReturn(id);
      if (moneyFirst) await payMoney(id);
      else await confirmReturn(returnId);
      expect(await statusOf(id)).toBe('APPROVED');
      expect((await addressRow(id)).deletedAt).toBeNull();
      if (moneyFirst) await confirmReturn(returnId);
      else await payMoney(id);
      await expectAddressDeleted(id);
      expect(await expectCompleted(id)).toContain('Products returned');
    },
    TIMEOUT,
  );

  it(
    'not received, then shipped again',
    async () => {
      const id = await feePaid(products('KEEP'));
      await giveAddress(id);
      const lost = await ship(id);
      ok(await creatorPost(`/api/shipments/${lost}/not-received`, { reason: 'Box was empty' }));
      expect(await statusOf(id)).toBe('COMMISSION_PAID');
      const again = await ship(id, 'TRACK002');
      ok(await creatorPost(`/api/shipments/${again}/received`));
      expect(await uploadAndApprove(id)).toBe('COMPLETED');
      const text = await expectCompleted(id);
      for (const words of ['Products not received', 'Box was empty', 'TRACK001', 'TRACK002']) {
        expect(text).toContain(words);
      }
      const sent = (await emailsOfDeal(id)).map((e) => e.bodyText);
      for (const secret of PRIVATE) {
        expect(sent.some((body) => body.includes(secret))).toBe(false);
      }
    },
    TIMEOUT,
  );
});

describe('an admin cancels a products deal', () => {
  const cancel = async (id: string) =>
    ok(await adminPost(`/api/admin/deals/${id}/cancel`, { note: 'Cancelled for the test.' }));

  async function shipped() {
    const id = await feePaid(products('RETURN'));
    await giveAddress(id);
    await ship(id);
    return id;
  }

  it(
    'with no open dispute: the address is deleted at once',
    async () => {
      const id = await shipped();
      expect((await addressRow(id)).deletedAt).toBeNull();
      await cancel(id);
      await expectAddressDeleted(id);
    },
    TIMEOUT,
  );

  it(
    'with an open dispute: the address stays until the dispute is resolved',
    async () => {
      const id = await shipped();
      const raised = ok(
        await creatorPost(`/api/deals/${id}/disputes`, {
          subject: 'Wrong products',
          description: 'These are not the products in the deal.',
        }),
        201,
      );
      await cancel(id);
      expect((await addressRow(id)).deletedAt).toBeNull();
      const read = ok(await call.get(`/api/admin/deals/${id}`, actors.admin.cookie));
      expect(read.deal.shippingAddress.masked).toMatchObject({ city: ADDRESS.city });
      for (const secret of PRIVATE) expect(JSON.stringify(read)).not.toContain(secret);

      ok(
        await adminPost(`/api/admin/disputes/${raised.dispute.id}/resolve`, {
          resolution: 'Talked to both sides.',
        }),
      );
      await expectAddressDeleted(id);
    },
    TIMEOUT,
  );
});
