import {
  ADDRESS_CANNOT_BE_SAVED,
  ADDRESS_LOCKED_BY_SHIPMENT,
  ADDRESS_NOT_ALLOWED_NOW,
  ADDRESS_NOT_NEEDED,
  DEAL_STATUSES,
  type DealStatus,
} from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import {
  dealEvents,
  dealShipments,
  dealShippingAddresses,
  deals,
  disputes,
  emailLog,
  users,
} from '../../src/db/schema/index.js';
import { shippingAddressReminderJob } from '../../src/jobs/shippingAddressReminder.js';
import { shippingAddressSweepJob } from '../../src/jobs/shippingAddressSweep.js';
import { softDeleteAndAnonymizeUser } from '../../src/meta/deletion.service.js';
import { setRealtime } from '../../src/realtime/emitter.js';
import { decryptAddressField, shippingKey } from '../../src/shipping/encryption.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import {
  NOW,
  brandWithBilling,
  creatorWithPayout,
  http,
  insertBarterDeal,
  insertDeal,
  sentEmails,
} from '../helpers/deals.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { DAY, HOUR, ago, jobCtx } from '../jobs/helpers.js';
import { buildTestEnv } from '../testEnv.js';

/** Everything the real logger writes during these tests. */
const logs = vi.hoisted(() => ({ lines: [] as string[] }));
vi.mock('../../src/logging/logger.js', async (original) => {
  const actual = await original<typeof import('../../src/logging/logger.js')>();
  const { Writable } = await import('node:stream');
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      logs.lines.push(String(chunk));
      callback();
    },
  });
  const level = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = 'debug';
  const logger = actual.buildLogger(destination);
  if (level === undefined) delete process.env.LOG_LEVEL;
  else process.env.LOG_LEVEL = level;
  return { ...actual, logger };
});

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
let clock = NOW;
const api = http(createApp(env, { now: () => clock }));

beforeAll(resetDb);
beforeEach(async () => {
  await truncateAll();
  clock = NOW;
  logs.lines.length = 0;
});
afterEach(() => setRealtime(null));
afterAll(closeDb);

const ADDRESS = {
  recipientName: 'Zebunisa Quillfeather',
  addressLine1: '77 Marigold Lantern Road',
  addressLine2: 'Flat 9B Heron House',
  city: 'Mysuru',
  state: 'Karnataka',
  pinCode: '560078',
  mobile: '+91 98765 01234',
  consent: true,
};
/** Nothing in this list may be seen by anyone but the deal's brand, or stored as plain text. */
const PRIVATE = [
  'Zebunisa',
  'Quillfeather',
  'Marigold',
  'Heron House',
  '560078',
  '9876501234',
  '98765 01234',
];
const MASKED = { recipientInitials: 'Z.Q.', city: 'Mysuru', state: 'Karnataka' };

function expectNothingPrivate(value: unknown) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  for (const part of PRIVATE) expect(text).not.toContain(part);
}

async function setup(status: DealStatus = 'COMMISSION_PAID') {
  const brand = await brandWithBilling();
  const creator = await creatorWithPayout();
  const deal = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', status, 0, {
    creatorId: creator.user.id,
    commissionPaidAt: NOW,
  });
  return { brand, creator, deal };
}

const path = (id: string) => `/api/deals/${id}/shipping-address`;
const save = (cookie: string | undefined, id: string, body: object = ADDRESS) =>
  api.send('put', path(id), cookie, body);
const read = (cookie: string | undefined, id: string) => api.get(path(id), cookie);
const detail = async (cookie: string, id: string) =>
  (await api.get(`/api/deals/${id}`, cookie)).body.deal;
const setStatus = (id: string, status: DealStatus) =>
  db.update(deals).set({ status }).where(eq(deals.id, id));
const dealRow = async (id: string) => (await db.select().from(deals).where(eq(deals.id, id)))[0]!;
const addressRow = async (id: string) =>
  (await db.select().from(dealShippingAddresses).where(eq(dealShippingAddresses.dealId, id)))[0]!;

async function saved(status: DealStatus = 'COMMISSION_PAID') {
  const parties = await setup();
  expect((await save(parties.creator.cookie, parties.deal.id)).status).toBe(200);
  if (status !== 'COMMISSION_PAID') await setStatus(parties.deal.id, status);
  return parties;
}

async function expectDeleted(id: string) {
  expect(await addressRow(id)).toMatchObject({
    recipientNameEncrypted: null,
    addressLine1Encrypted: null,
    addressLine2Encrypted: null,
    pinCodeEncrypted: null,
    mobileEncrypted: null,
    city: 'Mysuru',
    state: 'Karnataka',
    deletedAt: expect.any(Date),
  });
}

async function expectKept(id: string) {
  const row = await addressRow(id);
  expect(row.deletedAt).toBeNull();
  expect(row.mobileEncrypted).not.toBeNull();
}

describe('saving the address', () => {
  it('stores it encrypted and answers with the masked form only', async () => {
    const { creator, deal } = await setup();
    const res = await save(creator.cookie, deal.id);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ entered: true, masked: MASKED, address: null });

    const row = await addressRow(deal.id);
    expect(row).toMatchObject({ city: 'Mysuru', consentAt: NOW, enteredAt: NOW, replacedAt: null });
    expectNothingPrivate(row);
    const key = shippingKey(env)!;
    expect(decryptAddressField(row.recipientNameEncrypted!, key)).toBe(ADDRESS.recipientName);
    expect(decryptAddressField(row.mobileEncrypted!, key)).toBe('9876501234');
    expect(() =>
      decryptAddressField(
        row.mobileEncrypted!,
        shippingKey({ SHIPPING_ADDRESS_ENCRYPTION_KEY: 'another key' })!,
      ),
    ).toThrow();
  });

  it('is only for the confirmed creator of the deal', async () => {
    const { brand, deal } = await setup();
    const stranger = await creatorWithPayout();
    expect((await save(undefined, deal.id)).status).toBe(401);
    expect((await save(brand.cookie, deal.id)).status).toBe(403);
    expect((await save(stranger.cookie, deal.id)).status).toBe(404);
    expect(await db.select().from(dealShippingAddresses)).toHaveLength(0);
  });

  it.each(DEAL_STATUSES.filter((s) => !['DRAFT', 'OPEN', 'COMMISSION_PAID'].includes(s)))(
    'is refused in %s',
    async (status) => {
      const { creator, deal } = await setup(status);
      const res = await save(creator.cookie, deal.id);
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(ADDRESS_NOT_ALLOWED_NOW);
      expect(await db.select().from(dealShippingAddresses)).toHaveLength(0);
    },
  );

  it('is refused on a paid deal and on a location deal', async () => {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout();
    const mine = { creatorId: creator.user.id };
    const paid = await insertDeal(brand.user.id, 'COMMISSION_PAID', mine);
    const location = await insertBarterDeal(
      brand.user.id,
      'BARTER_LOCATION',
      'COMMISSION_PAID',
      0,
      mine,
    );
    for (const deal of [paid, location]) {
      const res = await save(creator.cookie, deal.id);
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(ADDRESS_NOT_NEEDED);
      expect((await read(brand.cookie, deal.id)).status).toBe(404);
      expect((await detail(brand.cookie, deal.id)).shippingAddress).toBeNull();
    }
  });

  it('refuses a bad body without echoing or logging what was typed', async () => {
    const { creator, deal } = await setup();
    const res = await save(creator.cookie, deal.id, {
      ...ADDRESS,
      pinCode: '056007',
      consent: false,
      landmark: 'Marigold Lantern',
    });
    expect(res.status).toBe(400);
    expectNothingPrivate(res.body);
    expect(JSON.stringify(res.body)).not.toContain('056007');
    expectNothingPrivate(logs.lines.join(''));
    expect(await db.select().from(dealShippingAddresses)).toHaveLength(0);
  });

  it('refuses when no key is configured, and stores nothing', async () => {
    const { creator, deal } = await setup();
    const keyless = http(
      createApp(buildTestEnv({ BARTER_DEALS_MODE: 'off', SHIPPING_ADDRESS_ENCRYPTION_KEY: '' }), {
        now: () => NOW,
      }),
    );
    const res = await keyless.send('put', path(deal.id), creator.cookie, ADDRESS);
    expect(res.status).toBe(503);
    expect(res.body.error.message).toBe(ADDRESS_CANNOT_BE_SAVED);
    expect(await db.select().from(dealShippingAddresses)).toHaveLength(0);
  });

  it('allows ten saves an hour for each creator', async () => {
    const { creator, deal } = await setup();
    for (let i = 0; i < 10; i += 1) expect((await save(creator.cookie, deal.id)).status).toBe(200);
    const res = await save(creator.cookie, deal.id);
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });
});

describe('the ship-by date', () => {
  it.each([
    ['2026-10-09T18:29:59Z', '2026-10-14'],
    ['2026-10-09T18:30:00Z', '2026-10-15'],
  ])('counts from the India date of %s', async (at, expected) => {
    clock = new Date(at);
    const { creator, deal } = await setup();
    await save(creator.cookie, deal.id);
    expect((await dealRow(deal.id)).shipByDate).toBe(expected);
  });

  it('stays where the first save put it when the address is replaced', async () => {
    const { creator, deal } = await saved();
    clock = new Date(NOW.getTime() + 3 * DAY);
    const res = await save(creator.cookie, deal.id, {
      ...ADDRESS,
      addressLine2: '',
      city: 'Hubballi',
    });

    expect(res.body.masked.city).toBe('Hubballi');
    expect((await dealRow(deal.id)).shipByDate).toBe('2026-10-14');
    expect(await addressRow(deal.id)).toMatchObject({
      enteredAt: NOW,
      replacedAt: clock,
      addressLine2Encrypted: null,
    });
    expect(await sentEmails('SHIPPING_ADDRESS_ADDED')).toHaveLength(1);
  });

  it('cannot be replaced once a shipment is recorded, even a refused one', async () => {
    const { brand, creator, deal } = await saved();
    await db.insert(dealShipments).values({
      dealId: deal.id,
      courierName: 'Delhivery',
      trackingId: 'DL-1234',
      recordedBy: brand.user.id,
      disputedAt: NOW,
      disputeReason: 'Nothing came',
    });
    const res = await save(creator.cookie, deal.id, { ...ADDRESS, city: 'Hubballi' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(ADDRESS_LOCKED_BY_SHIPMENT);
    expect(await addressRow(deal.id)).toMatchObject({ city: 'Mysuru', replacedAt: null });
  });

  it('two first saves at once make one row and one email', async () => {
    const { creator, deal } = await setup();
    const results = await Promise.all([
      save(creator.cookie, deal.id),
      save(creator.cookie, deal.id),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(await db.select().from(dealShippingAddresses)).toHaveLength(1);
    expect(await sentEmails('SHIPPING_ADDRESS_ADDED')).toHaveLength(1);
  });
});

describe('reading the address', () => {
  const FULL = {
    recipientName: ADDRESS.recipientName,
    addressLine1: ADDRESS.addressLine1,
    addressLine2: ADDRESS.addressLine2,
    city: 'Mysuru',
    state: 'Karnataka',
    pinCode: '560078',
    mobile: '9876501234',
  };

  it.each([
    'COMMISSION_PAID',
    'PRODUCT_RECEIVED',
    'CONTENT_UPLOADED',
    'REVISION_REQUESTED',
    'APPROVED',
  ] as const)('shows the brand everything in %s', async (status) => {
    const { brand, deal } = await saved(status);
    const res = await read(brand.cookie, deal.id);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ entered: true, masked: MASKED, address: FULL });
  });

  it.each(['COMPLETED', 'CANCELLED'] as const)(
    'shows the brand only the masked form in %s, even before deletion',
    async (status) => {
      const { brand, deal } = await saved(status);
      const res = await read(brand.cookie, deal.id);
      expect(res.body).toEqual({ entered: true, masked: MASKED, address: null });
    },
  );

  it('shows the creator and admins the masked form, and nobody else anything', async () => {
    const { creator, deal } = await saved();
    const admin = await adminUser();
    for (const cookie of [creator.cookie, admin.cookie]) {
      const res = await read(cookie, deal.id);
      expect(res.body).toEqual({ entered: true, masked: MASKED, address: null });
    }
    const otherBrand = await brandWithBilling();
    const otherCreator = await creatorWithPayout();
    expect((await read(otherBrand.cookie, deal.id)).status).toBe(404);
    expect((await read(otherCreator.cookie, deal.id)).status).toBe(404);
    expect((await read(undefined, deal.id)).status).toBe(401);
  });

  it('says there is none before it is entered', async () => {
    const { brand, deal } = await setup();
    expect((await read(brand.cookie, deal.id)).body).toEqual({
      entered: false,
      masked: null,
      address: null,
    });
  });

  it('masks the name with dots when the stored value cannot be read', async () => {
    const { brand, deal } = await saved();
    await db
      .update(dealShippingAddresses)
      .set({ recipientNameEncrypted: 'not-a-ciphertext' })
      .where(eq(dealShippingAddresses.dealId, deal.id));
    expect((await detail(brand.cookie, deal.id)).shippingAddress.masked.recipientInitials).toBe(
      '•••',
    );
  });
});

describe('the creator action and the turn', () => {
  const enter = (deal: { allowedActions: { action: string }[] }) =>
    deal.allowedActions.find((a) => a.action === 'ENTER_ADDRESS');
  const mine = async (cookie: string) => (await api.get('/api/deals/mine', cookie)).body.items[0];

  it('asks the creator for the address until it is there', async () => {
    const { brand, creator, deal } = await setup();
    expect(enter(await detail(creator.cookie, deal.id))).toMatchObject({ enabled: true });
    expect(enter(await detail(brand.cookie, deal.id))).toBeUndefined();
    expect(await mine(creator.cookie)).toMatchObject({ nextStep: 'ENTER_ADDRESS', yourTurn: true });

    await save(creator.cookie, deal.id);
    const saved = await detail(creator.cookie, deal.id);
    expect(enter(saved)).toBeUndefined();
    expect(
      saved.allowedActions.find((a: { action: string }) => a.action === 'CHANGE_ADDRESS'),
    ).toMatchObject({ enabled: true });
    // The ship-by date is for the parties of a products deal, and never part of the address.
    expect((await detail(brand.cookie, deal.id)).shipByDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(saved.productReceivedAt).toBeNull();
    expect(await mine(creator.cookie)).toMatchObject({
      nextStep: 'SHIP_PRODUCTS',
      yourTurn: false,
    });
  });
});

describe('deletion', () => {
  const cancel = (cookie: string, id: string) =>
    api.send('post', `/api/admin/deals/${id}/cancel`, cookie, { note: 'Cancelled on request' });
  const resolve = (cookie: string, disputeId: string) =>
    api.send('post', `/api/admin/disputes/${disputeId}/resolve`, cookie, { resolution: 'Done' });
  async function openDispute(cookie: string, dealId: string): Promise<string> {
    const res = await api.send('post', `/api/deals/${dealId}/disputes`, cookie, {
      subject: 'Problem',
      description: 'There is a problem',
    });
    expect(res.status).toBeLessThan(300);
    const [row] = await db.select().from(disputes).where(eq(disputes.status, 'OPEN'));
    return row!.id;
  }

  it('happens when the deal completes', async () => {
    const { brand, deal } = await saved('CONTENT_UPLOADED');
    const res = await api.send('post', `/api/deals/${deal.id}/approve`, brand.cookie, {});
    expect(res.body.deal.status).toBe('COMPLETED');
    await expectDeleted(deal.id);
    expect(res.body.deal.shippingAddress).toEqual({
      entered: true,
      masked: { recipientInitials: '•••', city: 'Mysuru', state: 'Karnataka' },
    });
  });

  it('happens when an admin cancels with no open dispute', async () => {
    const { deal } = await saved();
    const admin = await adminUser();
    expect((await cancel(admin.cookie, deal.id)).status).toBe(200);
    await expectDeleted(deal.id);
  });

  it('waits for the open dispute to be resolved on a cancelled deal', async () => {
    const { brand, creator, deal } = await saved();
    const admin = await adminUser();
    const disputeId = await openDispute(creator.cookie, deal.id);

    expect((await cancel(admin.cookie, deal.id)).status).toBe(200);
    await expectKept(deal.id);
    // Cancelled, so the brand no longer sees it while it is kept.
    expect((await read(brand.cookie, deal.id)).body.address).toBeNull();

    expect((await resolve(admin.cookie, disputeId)).status).toBe(200);
    await expectDeleted(deal.id);
  });

  it('does not happen when a dispute is resolved on a running deal', async () => {
    const { creator, deal } = await saved();
    const admin = await adminUser();
    const disputeId = await openDispute(creator.cookie, deal.id);
    await resolve(admin.cookie, disputeId);
    await expectKept(deal.id);
  });

  it.each([1, 2, 3])('happens when a cancel and a resolve run at once (round %i)', async () => {
    const { creator, deal } = await saved();
    const admin = await adminUser();
    const disputeId = await openDispute(creator.cookie, deal.id);
    const results = await Promise.all([
      cancel(admin.cookie, deal.id),
      resolve(admin.cookie, disputeId),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    await expectDeleted(deal.id);
  });

  it('happens when the creator account is deleted, and only for that creator', async () => {
    const first = await saved();
    const second = await saved();
    await softDeleteAndAnonymizeUser(first.creator.user.id);
    await expectDeleted(first.deal.id);
    await expectKept(second.deal.id);
  });

  it('is swept up by the daily job when something missed it', async () => {
    const completed = await saved('COMPLETED');
    const cancelled = await saved('CANCELLED');
    const disputed = await saved('CANCELLED');
    await db.insert(disputes).values({
      dealId: disputed.deal.id,
      raisedById: disputed.creator.user.id,
      subject: 'Problem',
      description: 'There is a problem',
    });
    const gone = await saved();
    await db.update(users).set({ deletedAt: NOW }).where(eq(users.id, gone.creator.user.id));
    const running = await saved();

    expect(await shippingAddressSweepJob.run(jobCtx(NOW))).toEqual({ cleared: 3 });
    for (const d of [completed, cancelled, gone]) await expectDeleted(d.deal.id);
    for (const d of [disputed, running]) await expectKept(d.deal.id);
    expect(await shippingAddressSweepJob.run(jobCtx(NOW))).toEqual({ cleared: 0 });
  });
});

describe('the reminder (email 22)', () => {
  it('reaches the creator once a day, only more than 24 hours after the fee with no address', async () => {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout();
    const mk = (status: DealStatus, paid: Date) =>
      insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', status, 0, {
        creatorId: creator.user.id,
        commissionPaidAt: paid,
      });
    const late = await mk('COMMISSION_PAID', ago(DAY + HOUR));
    await mk('COMMISSION_PAID', ago(DAY - HOUR));
    await mk('PRODUCT_RECEIVED', ago(3 * DAY));
    await insertBarterDeal(brand.user.id, 'BARTER_LOCATION', 'COMMISSION_PAID', 0, {
      creatorId: creator.user.id,
      commissionPaidAt: ago(3 * DAY),
    });
    await saved();

    expect(await shippingAddressReminderJob.run(jobCtx())).toMatchObject({ selected: 1, sent: 1 });
    expect(await shippingAddressReminderJob.run(jobCtx())).toMatchObject({ alreadySent: 1 });
    expect(await sentEmails('SHIPPING_ADDRESS_REMINDER')).toMatchObject([
      { dealId: late.id, toEmail: creator.user.email },
    ]);
    const nextDay = jobCtx(new Date(jobCtx().now().getTime() + DAY));
    expect((await shippingAddressReminderJob.run(nextDay)).sent).toBeGreaterThanOrEqual(1);
  });
});

describe('privacy', () => {
  it('keeps the address out of emails, events, sockets, logs and every page but the brand view', async () => {
    const emitted: unknown[] = [];
    setRealtime({ emit: (room, event, payload) => emitted.push({ room, event, payload }) });
    const { brand, creator, deal } = await setup();
    const admin = await adminUser();
    const owner = await ownerSessionCookie(env, NOW);

    await save(creator.cookie, deal.id);
    await read(brand.cookie, deal.id);

    const [email] = await sentEmails('SHIPPING_ADDRESS_ADDED');
    expect(email).toMatchObject({ toEmail: brand.user.email });
    expect(email?.bodyText).toContain(
      'The creator has added a shipping address. Ship the products by 14 Oct 2026.',
    );

    for (const cookie of [brand.cookie, creator.cookie, admin.cookie]) {
      const body = await detail(cookie, deal.id);
      expect(body.shippingAddress).toEqual({ entered: true, masked: MASKED });
      expectNothingPrivate(body);
      expectNothingPrivate((await api.get('/api/deals/mine', cookie)).body);
    }
    const adminDetail = await api.get(`/api/admin/deals/${deal.id}`, admin.cookie);
    expect(adminDetail.status).toBe(200);
    expectNothingPrivate(adminDetail.body);

    const ownerDetail = await api.get(`/api/owner/deals/${deal.id}`, owner);
    expect(ownerDetail.status).toBe(200);
    expect(ownerDetail.body.shippingAddress).toEqual({ entered: true, masked: MASKED });
    expectNothingPrivate(ownerDetail.body);

    expect(emitted.length).toBeGreaterThan(0);
    expectNothingPrivate(emitted);
    expectNothingPrivate(await db.select().from(emailLog));
    expectNothingPrivate(await db.select().from(dealEvents));
    expect(logs.lines.length).toBeGreaterThan(0);
    expectNothingPrivate(logs.lines.join(''));
  });
});
