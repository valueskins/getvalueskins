import {
  NO_RETURN_TO_CONFIRM,
  PAYMENT_ALREADY_CONFIRMED,
  RETURN_ALREADY_CONFIRMED,
  RETURN_ALREADY_DECIDED,
  RETURN_DEAL_CHANGED,
  RETURN_NOT_ALLOWED_NOW,
  RETURN_NOT_NEEDED,
  RETURN_WAITING_FOR_BRAND,
  type DealStatus,
} from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { dealEvents, dealReturns, deals } from '../../src/db/schema/index.js';
import { transitionDeal } from '../../src/deals/stateMachine.js';
import { returnConfirmReminderJob } from '../../src/jobs/returnConfirmReminder.js';
import { returnDueReminderJob } from '../../src/jobs/returnDueReminder.js';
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
import { ownerSessionCookie } from '../helpers/owner.js';
import { DAY, jobCtx } from '../jobs/helpers.js';
import { confirmPayment, recordPayment } from '../payments/fixture.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
let clock = NOW;
const api = http(createApp(env, { now: () => clock }));

beforeAll(resetDb);
beforeEach(async () => {
  await truncateAll();
  clock = NOW;
});
afterEach(() => setRealtime(null));
afterAll(closeDb);

const PARCEL = { courierName: 'Delhivery', trackingId: 'BACK-12345' };
const ADDRESS = {
  recipientName: 'Zebunisa Quillfeather',
  addressLine1: '77 Marigold Lantern Road',
  city: 'Mysuru',
  state: 'Karnataka',
  pinCode: '560078',
  mobile: '9876501234',
  consent: true,
};

/** An approved products deal that must be returned, with ₹`money` for the creator (0 is none). */
async function setup({ money = 500, disposition = 'RETURN' as 'RETURN' | 'KEEP' } = {}) {
  const brand = await brandWithBilling();
  const creator = await creatorWithPayout();
  const deal = await insertBarterDeal(brand.user.id, 'BARTER_PRODUCTS', 'APPROVED', money, {
    creatorId: creator.user.id,
    productDisposition: disposition,
    commissionPaidAt: NOW,
    approvedAt: NOW,
  });
  return { brand, creator, deal };
}
type Parties = Awaited<ReturnType<typeof setup>>;

const send = (cookie: string | undefined, dealId: string, body: object = PARCEL) =>
  api.send('post', `/api/deals/${dealId}/returns`, cookie, body);
const confirm = (cookie: string | undefined, id: string) =>
  api.send('post', `/api/returns/${id}/confirm`, cookie);
const refuse = (cookie: string | undefined, id: string, reason = 'The box was empty') =>
  api.send('post', `/api/returns/${id}/not-received`, cookie, { reason });

async function sent(parties: Parties) {
  const res = await send(parties.creator.cookie, parties.deal.id);
  expect(res.status).toBe(201);
  return res.body.productReturn.id as string;
}
async function paid(parties: Parties) {
  const res = await recordPayment(api, parties.brand, parties.deal.id, 'FINAL');
  expect(res.status).toBe(201);
  return res.body.directPayment.id as string;
}

const detail = async (cookie: string, id: string) =>
  (await api.get(`/api/deals/${id}`, cookie)).body.deal;
const mine = async (cookie: string) => (await api.get('/api/deals/mine', cookie)).body.items[0];
const action = (body: { allowedActions: { action: string }[] }, name: string) =>
  body.allowedActions.find((a) => a.action === name);
const dealRow = async (id: string) => (await db.select().from(deals).where(eq(deals.id, id)))[0]!;
const rows = () => db.select().from(dealReturns);
const events = (id: string) => db.select().from(dealEvents).where(eq(dealEvents.dealId, id));
const kinds = async (id: string) =>
  (await events(id)).map((e) => (e.metadata as { kind?: string } | null)?.kind ?? e.toStatus);
const completions = async (id: string) =>
  (await events(id)).filter((e) => e.fromStatus === 'APPROVED' && e.toStatus === 'COMPLETED');
const setStatus = (id: string, status: DealStatus) =>
  db.update(deals).set({ status }).where(eq(deals.id, id));

describe('approval on a "return" deal', () => {
  it.each([
    [0, 'Send the products back to the brand.'],
    [500, 'Waiting for the payment. Send the products back to the brand.'],
  ])('waits in APPROVED with ₹%s of money', async (money, wording) => {
    const { brand, deal } = await setup({ money });
    await setStatus(deal.id, 'CONTENT_UPLOADED');
    const res = await api.send('post', `/api/deals/${deal.id}/approve`, brand.cookie);
    expect(res.status).toBe(200);
    expect((await dealRow(deal.id)).status).toBe('APPROVED');
    const [email] = await sentEmails('CONTENT_APPROVED');
    expect(email?.bodyText).toContain(wording);
    expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(0);
  });
});

describe('the return, then the money', () => {
  it('stays APPROVED after the return and completes with the money', async () => {
    const emitted: string[] = [];
    setRealtime({ emit: (_room, event) => emitted.push(event) });
    const parties = await setup();
    const { brand, creator, deal } = parties;

    const before = await detail(creator.cookie, deal.id);
    expect(action(before, 'RECORD_RETURN')).toMatchObject({ enabled: true });
    expect(action(await detail(brand.cookie, deal.id), 'CONFIRM_RETURN')).toMatchObject({
      enabled: false,
      reason: NO_RETURN_TO_CONFIRM,
    });
    // Both sides have something to do at once.
    expect(await mine(brand.cookie)).toMatchObject({ nextStep: 'PAY_FINAL', yourTurn: true });
    expect(await mine(creator.cookie)).toMatchObject({
      nextStep: 'RECORD_RETURN',
      yourTurn: true,
    });

    emitted.length = 0;
    const id = await sent(parties);
    expect((await dealRow(deal.id)).status).toBe('APPROVED');
    expect(emitted).toContain('deal:updated');
    const [told] = await sentEmails('RETURN_RECORDED');
    expect(told).toMatchObject({ toEmail: brand.user.email });
    expect(told?.bodyText).toContain('BACK-12345');
    expect(action(await detail(creator.cookie, deal.id), 'RECORD_RETURN')).toMatchObject({
      enabled: false,
      reason: RETURN_WAITING_FOR_BRAND,
    });
    expect(action(await detail(brand.cookie, deal.id), 'CONFIRM_RETURN')).toMatchObject({
      enabled: true,
    });

    const res = await confirm(brand.cookie, id);
    expect(res.status).toBe(200);
    expect(res.body.productReturn).toMatchObject({ ...PARCEL, status: 'RETURNED' });
    expect(res.body.deal.status).toBe('APPROVED');
    expect((await dealRow(deal.id)).completedAt).toBeNull();
    expect((await rows())[0]).toMatchObject({ confirmedBy: brand.user.id });
    expect(await kinds(deal.id)).toContain('RETURN_CONFIRMED');
    expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(0);
    expect((await sentEmails('RETURN_CONFIRMED'))[0]?.bodyText).toContain(
      'The deal completes when you confirm the payment arrived.',
    );
    expect(await mine(creator.cookie)).toMatchObject({ nextStep: 'PAY_FINAL', yourTurn: false });

    const record = await paid(parties);
    const done = await confirmPayment(api, creator, record);
    expect(done.status).toBe(200);
    expect(done.body.deal.status).toBe('COMPLETED');
    expect(await dealRow(deal.id)).toMatchObject({ status: 'COMPLETED', completedAt: NOW });
    expect(await completions(deal.id)).toHaveLength(1);
    expect((await completions(deal.id))[0]).toMatchObject({ actorId: creator.user.id });
    expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(2);
  });
});

describe('the money, then the return', () => {
  it('stays APPROVED after the money and completes with the return', async () => {
    const parties = await setup();
    const { brand, creator, deal } = parties;
    const record = await paid(parties);
    const res = await confirmPayment(api, creator, record);
    expect(res.status).toBe(200);
    expect(res.body.deal.status).toBe('APPROVED');
    expect(await kinds(deal.id)).toContain('PAYMENT_CONFIRMED');
    expect(await sentEmails('FINAL_PAYMENT_DONE')).toHaveLength(2);
    expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(0);
    expect(res.body.deal.documents.map((d: { kind: string }) => d.kind)).toContain(
      'final-payment-record',
    );

    // Nothing is due any more.
    for (const cookie of [brand.cookie, creator.cookie]) {
      const actions = (await detail(cookie, deal.id)).allowedActions.map(
        (a: { action: string }) => a.action,
      );
      expect(actions).not.toContain('PAY_FINAL');
      expect(actions).not.toContain('CONFIRM_PAYMENT_RECEIVED');
    }
    expect(await mine(brand.cookie)).toMatchObject({ nextStep: 'RECORD_RETURN', yourTurn: false });
    expect((await confirmPayment(api, creator, record)).status).toBe(409);

    const id = await sent(parties);
    const done = await confirm(brand.cookie, id);
    expect(done.status).toBe(200);
    expect(done.body.deal.status).toBe('COMPLETED');
    expect(await dealRow(deal.id)).toMatchObject({ status: 'COMPLETED', completedAt: NOW });
    expect((await completions(deal.id))[0]).toMatchObject({ actorId: brand.user.id });
    expect(await kinds(deal.id)).not.toContain('RETURN_CONFIRMED');
    expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(2);
    expect((await sentEmails('RETURN_CONFIRMED'))[0]?.bodyText).toContain('The deal is complete.');
  });

  it('closes the creator UPI ID and takes no second payment', async () => {
    const parties = await setup();
    const { brand, creator, deal } = parties;
    const path = `/api/deals/${deal.id}/direct-payment`;
    const open = await api.get(path, brand.cookie);
    expect(open.body.payee.vpa).toBe(creator.user.payoutVpa);

    await confirmPayment(api, creator, await paid(parties));
    const closed = await api.get(path, brand.cookie);
    expect(closed.body).toMatchObject({ blocked: 'not_due', payee: null, upiUri: null });
    expect(JSON.stringify(closed.body)).not.toContain(creator.user.payoutVpa);
    const again = await recordPayment(api, brand, deal.id, 'FINAL', 'UTR999999999');
    expect(again.status).toBe(409);
    expect(again.body.error.message).toBe(PAYMENT_ALREADY_CONFIRMED);
  });

  it('is no longer counted as money owed on the owner page', async () => {
    const parties = await setup();
    const owner = await ownerSessionCookie(env, NOW);
    const inProgress = async () => (await api.get('/api/owner/in-progress', owner)).body;
    expect(await inProgress()).toMatchObject({ totalCount: 1, totalOwedPaise: 500_00 });
    await confirmPayment(api, parties.creator, await paid(parties));
    expect(await inProgress()).toMatchObject({ totalCount: 0, totalOwedPaise: 0 });
  });
});

describe('no money', () => {
  it('completes with the return alone', async () => {
    const parties = await setup({ money: 0 });
    expect(await mine(parties.brand.cookie)).toMatchObject({
      nextStep: 'RECORD_RETURN',
      yourTurn: false,
    });
    const id = await sent(parties);
    expect(await mine(parties.brand.cookie)).toMatchObject({
      nextStep: 'CONFIRM_RETURN',
      yourTurn: true,
    });
    const res = await confirm(parties.brand.cookie, id);
    expect(res.body.deal.status).toBe('COMPLETED');
    expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(2);
  });
});

describe('both at once', () => {
  it('the money and the return make exactly one completion, every time', async () => {
    for (let round = 0; round < 8; round++) {
      await truncateAll();
      const parties = await setup();
      const record = await paid(parties);
      const id = await sent(parties);
      const results = await Promise.all([
        confirmPayment(api, parties.creator, record),
        confirm(parties.brand.cookie, id),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect((await dealRow(parties.deal.id)).status).toBe('COMPLETED');
      expect(await completions(parties.deal.id)).toHaveLength(1);
      expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(2);
    }
  });

  it.each([0, 500])('two confirmations of one return: one wins (₹%s)', async (money) => {
    const parties = await setup({ money });
    const id = await sent(parties);
    const results = await Promise.all([
      confirm(parties.brand.cookie, id),
      confirm(parties.brand.cookie, id),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await sentEmails('RETURN_CONFIRMED')).toHaveLength(1);
  });

  it('two records make one', async () => {
    const parties = await setup();
    const results = await Promise.all([
      send(parties.creator.cookie, parties.deal.id),
      send(parties.creator.cookie, parties.deal.id),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await rows()).toHaveLength(1);
  });
});

describe('not received back', () => {
  it('keeps the deal, tells everyone and takes a new record', async () => {
    const parties = await setup({ money: 0 });
    const { brand, creator, deal } = parties;
    const id = await sent(parties);
    const res = await refuse(brand.cookie, id);
    expect(res.status).toBe(200);
    expect(res.body.productReturn).toMatchObject({
      status: 'NOT_RECEIVED',
      disputeReason: 'The box was empty',
    });
    expect((await dealRow(deal.id)).status).toBe('APPROVED');
    expect(
      (await events(deal.id)).find(
        (e) => (e.metadata as { kind?: string }).kind === 'RETURN_NOT_RECEIVED',
      ),
    ).toMatchObject({ note: 'The box was empty', actorId: brand.user.id });
    const mails = await sentEmails('RETURN_NOT_RECEIVED');
    expect(mails.map((m) => m.toEmail).sort()).toEqual(
      [brand.user.email, creator.user.email].sort(),
    );
    const alerts = await sentEmails('ADMIN_ALERT');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ toEmail: env.DISPUTE_EMAIL });
    expect(alerts[0]?.bodyText).toContain(deal.shortId);

    const again = await sent(parties);
    expect((await confirm(brand.cookie, again)).body.deal.status).toBe('COMPLETED');
    const admin = await adminUser();
    const adminDetail = await api.get(`/api/admin/deals/${deal.id}`, admin.cookie);
    expect(adminDetail.body.deal.returns.map((r: { status: string }) => r.status)).toEqual([
      'NOT_RECEIVED',
      'RETURNED',
    ]);
  });

  it('a decided return cannot be decided again, or recorded again once confirmed', async () => {
    const parties = await setup();
    const { brand, creator, deal } = parties;
    const id = await sent(parties);
    expect((await refuse(brand.cookie, id, '  ')).status).toBe(400);
    expect((await confirm(brand.cookie, id)).status).toBe(200);
    for (const res of [await confirm(brand.cookie, id), await refuse(brand.cookie, id)]) {
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(RETURN_ALREADY_DECIDED);
    }
    const again = await send(creator.cookie, deal.id);
    expect(again.status).toBe(409);
    expect(again.body.error.message).toBe(RETURN_ALREADY_CONFIRMED);
    expect(action(await detail(creator.cookie, deal.id), 'RECORD_RETURN')).toMatchObject({
      enabled: false,
      reason: RETURN_ALREADY_CONFIRMED,
    });
  });
});

describe('when a return cannot be recorded or decided', () => {
  it('is only for a "return" deal', async () => {
    const { creator, brand, deal } = await setup({ disposition: 'KEEP' });
    const res = await send(creator.cookie, deal.id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(RETURN_NOT_NEEDED);
    expect(await detail(brand.cookie, deal.id)).not.toHaveProperty('returns');
  });

  it('is only after approval', async () => {
    const { creator, deal } = await setup();
    for (const status of ['CONTENT_UPLOADED', 'COMPLETED', 'CANCELLED'] as const) {
      await setStatus(deal.id, status);
      const res = await send(creator.cookie, deal.id);
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(RETURN_NOT_ALLOWED_NOW);
    }
    expect(await rows()).toHaveLength(0);
  });

  it('leaves the return of a cancelled deal alone', async () => {
    const parties = await setup();
    const id = await sent(parties);
    await setStatus(parties.deal.id, 'CANCELLED');
    for (const res of [
      await confirm(parties.brand.cookie, id),
      await refuse(parties.brand.cookie, id),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(RETURN_DEAL_CHANGED);
    }
    expect((await rows())[0]).toMatchObject({ returnedAt: null, disputedAt: null });
  });

  it('rejects a bad body', async () => {
    const { creator, deal } = await setup();
    for (const body of [
      { courierName: 'D', trackingId: 'abc' },
      { ...PARCEL, extra: true },
    ]) {
      expect((await send(creator.cookie, deal.id, body)).status).toBe(400);
    }
    expect(await rows()).toHaveLength(0);
  });
});

describe('authorization', () => {
  it('lets only the confirmed creator record', async () => {
    const { brand, deal } = await setup();
    const other = await creatorWithPayout();
    const admin = await adminUser();
    expect((await send(undefined, deal.id)).status).toBe(401);
    expect((await send(brand.cookie, deal.id)).status).toBe(403);
    expect((await send(other.cookie, deal.id)).status).toBe(404);
    expect((await send(admin.cookie, deal.id)).status).toBe(403);
    expect((await send(other.cookie, 'not-an-id')).status).toBe(404);
    expect(await rows()).toHaveLength(0);
  });

  it('lets only the deal brand decide', async () => {
    const parties = await setup();
    const id = await sent(parties);
    const otherBrand = await brandWithBilling();
    const admin = await adminUser();
    for (const decide of [confirm, (c: string | undefined, r: string) => refuse(c, r)]) {
      expect((await decide(undefined, id)).status).toBe(401);
      expect((await decide(parties.creator.cookie, id)).status).toBe(403);
      expect((await decide(otherBrand.cookie, id)).status).toBe(404);
      expect((await decide(admin.cookie, id)).status).toBe(403);
    }
    expect((await confirm(otherBrand.cookie, 'not-an-id')).status).toBe(404);
    expect((await rows())[0]).toMatchObject({ returnedAt: null, disputedAt: null });
  });

  it('shows returns to the two parties and admins only', async () => {
    const parties = await setup();
    await sent(parties);
    const admin = await adminUser();
    for (const cookie of [parties.brand.cookie, parties.creator.cookie, admin.cookie]) {
      expect((await detail(cookie, parties.deal.id)).returns).toHaveLength(1);
    }
    const stranger = await creatorWithPayout();
    expect((await api.get(`/api/deals/${parties.deal.id}`, stranger.cookie)).status).toBe(404);
  });

  it('limits records to 10 an hour per creator', async () => {
    const { creator, deal } = await setup();
    for (let i = 0; i < 10; i++) await send(creator.cookie, deal.id);
    const limited = await send(creator.cookie, deal.id);
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('limits decisions to 20 an hour per brand', async () => {
    const parties = await setup();
    const id = await sent(parties);
    for (let i = 0; i < 20; i++) await confirm(parties.brand.cookie, id);
    const limited = await refuse(parties.brand.cookie, id);
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
  });
});

describe('the address for the pickup', () => {
  it('stays open to the brand in APPROVED and is deleted at completion', async () => {
    const parties = await setup({ money: 0 });
    const { brand, creator, deal } = parties;
    await setStatus(deal.id, 'COMMISSION_PAID');
    const path = `/api/deals/${deal.id}/shipping-address`;
    expect((await api.send('put', path, creator.cookie, ADDRESS)).status).toBe(200);
    await setStatus(deal.id, 'APPROVED');
    expect((await api.get(path, brand.cookie)).body.address).toMatchObject({ pinCode: '560078' });
    await confirm(brand.cookie, await sent(parties));
    expect((await api.get(path, brand.cookie)).body.address).toBeNull();
  });
});

describe('reminders', () => {
  const MINUTE = 60 * 1000;
  const at = (ms: number) => new Date(NOW.getTime() + ms);

  it('reminds the creator 48 hours after approval, once a day, until a return is recorded', async () => {
    const parties = await setup();
    const run = (ms: number) => returnDueReminderJob.run(jobCtx(at(ms)));
    expect(await run(2 * DAY - MINUTE)).toMatchObject({ selected: 0 });
    expect(await run(2 * DAY + MINUTE)).toMatchObject({ selected: 1, sent: 1 });
    expect(await run(2 * DAY + 2 * MINUTE)).toMatchObject({ alreadySent: 1 });
    const [mail] = await sentEmails('RETURN_DUE_REMINDER');
    expect(mail).toMatchObject({ toEmail: parties.creator.user.email });

    clock = at(3 * DAY);
    const id = await sent(parties);
    expect(await run(10 * DAY)).toMatchObject({ selected: 0 });

    // The 48 hours start again when the brand says it did not come back.
    await refuse(parties.brand.cookie, id);
    expect(await run(5 * DAY - MINUTE)).toMatchObject({ selected: 0 });
    expect(await run(5 * DAY + MINUTE)).toMatchObject({ selected: 1, sent: 1 });
  });

  it('reminds the brand after a return has waited 3 days, once a day', async () => {
    const parties = await setup();
    await sent(parties);
    const run = (ms: number) => returnConfirmReminderJob.run(jobCtx(at(ms)));
    expect(await run(3 * DAY - MINUTE)).toMatchObject({ selected: 0 });
    expect(await run(3 * DAY + MINUTE)).toMatchObject({ selected: 1, sent: 1 });
    expect(await run(3 * DAY + 2 * MINUTE)).toMatchObject({ alreadySent: 1 });
    expect(await run(4 * DAY + MINUTE)).toMatchObject({ sent: 1 });
    const mails = await sentEmails('RETURN_CONFIRM_REMINDER');
    expect(mails).toHaveLength(2);
    expect(mails[0]).toMatchObject({ toEmail: parties.brand.user.email });
    expect(mails[0]?.bodyText).toContain('BACK-12345');
  });

  it('sends neither for a cancelled deal or a "keep" deal', async () => {
    const parties = await setup();
    await sent(parties);
    await setStatus(parties.deal.id, 'CANCELLED');
    await setup({ disposition: 'KEEP' });
    const late = jobCtx(at(30 * DAY));
    expect(await returnDueReminderJob.run(late)).toMatchObject({ selected: 0 });
    expect(await returnConfirmReminderJob.run(late)).toMatchObject({ selected: 0 });
  });
});

describe('transitionDeal with a `when` that says no', () => {
  it('keeps what it wrote and does nothing else', async () => {
    const emitted: string[] = [];
    setRealtime({ emit: (_room, event) => emitted.push(event) });
    const { brand, deal } = await setup();
    let ran = false;
    const after = await transitionDeal({
      dealId: deal.id,
      from: 'APPROVED',
      to: 'COMPLETED',
      actor: { role: 'BRAND', id: brand.user.id },
      patch: { completedAt: NOW },
      when: async (tx) => {
        await tx.update(deals).set({ feedback: 'saved' }).where(eq(deals.id, deal.id));
        return false;
      },
      afterCommit: [
        async () => {
          ran = true;
        },
      ],
    });
    expect(after.status).toBe('APPROVED');
    expect(await dealRow(deal.id)).toMatchObject({
      status: 'APPROVED',
      completedAt: null,
      feedback: 'saved',
    });
    expect(await events(deal.id)).toHaveLength(0);
    expect(emitted).toEqual([]);
    expect(ran).toBe(false);
  });
});
