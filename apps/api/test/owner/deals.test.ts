import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Express } from 'express';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { brandBilling, disputes, ownerHiddenDeals, users } from '../../src/db/schema/index.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import {
  NOW,
  brandWithBilling,
  creatorWithPayout,
  http,
  insertApplication,
  insertDeal,
} from '../helpers/deals.js';
import { DRIVE_LINK, runDeal } from '../helpers/lifecycle.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { confirmPayment, notReceived, recordPayment } from '../payments/fixture.js';
import {
  newOrdersState,
  ordersHandlers,
  type OrdersMockState,
} from '../payments/razorpayOrdersMock.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
const server = setupServer();
let app: Express;
let owner: string;
let razorpay: OrdersMockState;

/** An instant written as India Standard Time wall-clock time. */
const ist = (wallClock: string) => new Date(`${wallClock}+05:30`);

beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'bypass' });
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  razorpay = newOrdersState();
  server.use(...ordersHandlers(razorpay));
  app = createApp(env, {
    now: () => NOW,
    razorpayClientOptions: { baseDelayMs: 0, sleep: async () => {} },
  });
  owner = await ownerSessionCookie(env, NOW);
});
afterEach(() => server.resetHandlers());
afterAll(async () => {
  server.close();
  await closeDb();
});

const list = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/deals${query}`, cookie ?? undefined);
const detail = (id: string, cookie: string | null = owner) =>
  http(app).get(`/api/owner/deals/${id}`, cookie ?? undefined);
const ids = (res: { body: { items: { id: string }[] } }) => res.body.items.map((i) => i.id);

describe('owner deal routes refuse anyone without an owner session', () => {
  it('answers 401 with no session, an admin session and a brand session', async () => {
    const brand = await brandWithBilling();
    const deal = await insertDeal(brand.user.id, 'OPEN');
    const admin = await adminUser();
    for (const cookie of [null, admin.cookie, brand.cookie]) {
      expect((await list('', cookie)).status).toBe(401);
      expect((await detail(deal.id, cookie)).status).toBe(401);
    }
  });
});

describe('GET /api/owner/deals', () => {
  it('lists every deal, drafts included, newest first, with every column', async () => {
    const brand = await brandWithBilling({ username: 'testbrand', name: 'Test Brand' });
    await db
      .update(brandBilling)
      .set({ gstin: '29ABCDE1234F1Z5' })
      .where(eq(brandBilling.userId, brand.user.id));
    const creator = await creatorWithPayout('ACTIVE', {
      username: 'testcreator',
      name: 'Test Creator',
    });
    const other = await creatorWithPayout();
    const draft = await insertDeal(brand.user.id, 'DRAFT', { title: null, description: null });
    const paid = await insertDeal(brand.user.id, 'ADVANCE_PAID', {
      creatorId: creator.user.id,
      confirmedAt: ist('2026-10-03T10:00:00'),
      commissionPaidAt: ist('2026-10-04T10:00:00'),
      advancePaidAt: ist('2026-10-05T10:00:00'),
    });
    await insertApplication(paid.id, creator.user.id, 'CONFIRMED');
    await insertApplication(paid.id, other.user.id, 'REJECTED');

    const res = await list();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.total).toBe(2);
    expect(res.body.nextCursor).toBeNull();
    expect(ids(res)).toEqual([paid.id, draft.id]);

    expect(res.body.items[1]).toMatchObject({
      shortId: draft.shortId,
      title: null,
      status: 'DRAFT',
      creator: null,
      applicationCount: 0,
      budgetPaise: 10_000_00,
      commissionTotalPaise: null,
      publishedAt: null,
      invoices: [],
    });
    expect(res.body.items[0]).toEqual({
      id: paid.id,
      shortId: paid.shortId,
      title: paid.title,
      status: 'ADVANCE_PAID',
      hidden: false,
      hiddenAt: null,
      brand: {
        username: 'testbrand',
        name: 'Test Brand',
        billingName: 'Brand Pvt Ltd',
        gstin: '29ABCDE1234F1Z5',
      },
      creator: { username: 'testcreator', name: 'Test Creator' },
      applicationCount: 2,
      kind: 'PAID',
      productDisposition: null,
      productLineCount: 0,
      latestShipmentStatus: null,
      latestReturnStatus: null,
      budgetPaise: paid.budgetPaise,
      creatorAmountPaise: paid.creatorAmountPaise,
      advancePaise: paid.advancePaise,
      finalPaise: paid.finalPaise,
      commissionBasePaise: paid.commissionBasePaise,
      commissionGstPaise: paid.commissionGstPaise,
      commissionTotalPaise: paid.commissionTotalPaise,
      createdAt: paid.createdAt.toISOString(),
      publishedAt: NOW.toISOString(),
      confirmedAt: ist('2026-10-03T10:00:00').toISOString(),
      commissionPaidAt: ist('2026-10-04T10:00:00').toISOString(),
      advancePaidAt: ist('2026-10-05T10:00:00').toISOString(),
      completedAt: null,
      invoices: [],
      // No captured fee payment row here: Razorpay fees are covered in razorpay.test.ts.
      razorpayFeePaise: null,
      netPaise: null,
      razorpayFeeUnavailable: false,
    });
  });

  it('lists the invoice and payment record numbers of a completed deal, and its dates', async () => {
    const { deal } = await runDeal(http(app), razorpay, 'COMPLETED');
    const res = await list();
    const [row] = res.body.items;
    expect(row.id).toBe(deal.id);
    expect(row.status).toBe('COMPLETED');
    expect(row.invoices.map((i: { kind: string }) => i.kind)).toEqual([
      'COMMISSION_TAX_INVOICE',
      'ADVANCE_PAYMENT_RECORD',
      'FINAL_PAYMENT_RECORD',
    ]);
    expect(row.invoices[0].number).toMatch(/^VS\//);
    expect(row.invoices[1].number).toMatch(/^VS-PR\//);
    for (const key of ['commissionPaidAt', 'advancePaidAt', 'completedAt']) {
      expect(row[key], key).toBe(NOW.toISOString());
    }
  });

  it('filters by the creation date in India Standard Time, both days included', async () => {
    const brand = await brandWithBilling();
    const before = await insertDeal(brand.user.id, 'OPEN', {
      createdAt: ist('2026-09-30T23:59:59'),
    });
    const first = await insertDeal(brand.user.id, 'OPEN', {
      createdAt: ist('2026-10-01T00:00:00'),
    });
    const last = await insertDeal(brand.user.id, 'OPEN', { createdAt: ist('2026-10-31T23:59:59') });
    const after = await insertDeal(brand.user.id, 'OPEN', {
      createdAt: ist('2026-11-01T00:00:00'),
    });

    const october = await list('?from=2026-10-01&to=2026-10-31');
    expect(ids(october)).toEqual([last.id, first.id]);
    expect(october.body.total).toBe(2);
    expect((await list()).body.total).toBe(4);
    expect(ids(await list('?from=2026-11-01&to=2026-11-01'))).toEqual([after.id]);
    expect(ids(await list('?from=2026-09-30&to=2026-09-30'))).toEqual([before.id]);
  });

  it('filters by status', async () => {
    const brand = await brandWithBilling();
    const open = await insertDeal(brand.user.id, 'OPEN');
    await insertDeal(brand.user.id, 'DRAFT');
    const res = await list('?status=OPEN');
    expect(ids(res)).toEqual([open.id]);
    expect(res.body.total).toBe(1);
  });

  it('searches by short id prefix, brand username and creator username, in any case', async () => {
    const brand = await brandWithBilling({ username: 'kurtabrand' });
    const otherBrand = await brandWithBilling({ username: 'shoebrand' });
    const creator = await creatorWithPayout('ACTIVE', { username: 'stylecreator' });
    const a = await insertDeal(brand.user.id, 'OPEN', { shortId: 'AB12CD34' });
    const b = await insertDeal(otherBrand.user.id, 'CONFIRMED', { creatorId: creator.user.id });

    expect(ids(await list('?q=ab12'))).toEqual([a.id]);
    expect(ids(await list('?q=KURTA'))).toEqual([a.id]);
    expect(ids(await list('?q=%40shoe'))).toEqual([b.id]);
    expect(ids(await list('?q=Style'))).toEqual([b.id]);
    expect(ids(await list('?q=%25'))).toEqual([]);
    expect((await list('?q=brand')).body.total).toBe(2);
  });

  it('shows a deleted account as Deleted user and never matches its anonymized username', async () => {
    const brand = await brandWithBilling({ username: 'gonebrand' });
    const deal = await insertDeal(brand.user.id, 'OPEN');
    await db
      .update(users)
      .set({
        deletedAt: NOW,
        username: `deleted_${brand.user.id.slice(0, 8)}`,
        name: 'Deleted user',
      })
      .where(eq(users.id, brand.user.id));
    await db.delete(brandBilling).where(eq(brandBilling.userId, brand.user.id));

    const [row] = (await list()).body.items;
    expect(row.id).toBe(deal.id);
    expect(row.brand).toEqual({
      username: 'Deleted user',
      name: null,
      billingName: null,
      gstin: null,
    });
    expect(ids(await list('?q=deleted'))).toEqual([]);
  });

  it('pages 25 at a time with a cursor, without gaps or repeats', async () => {
    const brand = await brandWithBilling();
    for (let n = 0; n < 27; n += 1) await insertDeal(brand.user.id, 'OPEN');
    const first = await list();
    expect(first.body.items).toHaveLength(25);
    expect(first.body.total).toBe(27);
    const second = await list(`?cursor=${first.body.nextCursor as string}`);
    expect(second.body.items).toHaveLength(2);
    expect(second.body.nextCursor).toBeNull();
    expect(second.body.total).toBe(27);
    const all = [...ids(first), ...ids(second)];
    expect(new Set(all).size).toBe(27);
    expect((await list('?cursor=not-a-cursor')).status).toBe(400);
  });

  it('leaves hidden deals out by default and lists them marked with showHidden=true', async () => {
    const brand = await brandWithBilling();
    const shown = await insertDeal(brand.user.id, 'OPEN');
    const hidden = await insertDeal(brand.user.id, 'OPEN');
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });

    const normal = await list();
    expect(ids(normal)).toEqual([shown.id]);
    expect(normal.body.total).toBe(1);
    expect(ids(await list('?showHidden=false'))).toEqual([shown.id]);

    const all = await list('?showHidden=true');
    expect(all.body.total).toBe(2);
    expect(
      all.body.items.map((i: { id: string; hidden: boolean; hiddenAt: string | null }) => [
        i.id,
        i.hidden,
        i.hiddenAt,
      ]),
    ).toEqual([
      [hidden.id, true, NOW.toISOString()],
      [shown.id, false, null],
    ]);
  });

  it('refuses a bad query with 400', async () => {
    for (const query of ['?status=NOPE', '?showHidden=1', '?page=2', '?from=2026-10-01', '?q=']) {
      expect((await list(query)).status, query).toBe(400);
    }
  });
});

describe('GET /api/owner/deals/:id', () => {
  it('shows the row, payments, payment records, content, disputes, emails and history', async () => {
    const call = http(app);
    const { deal, brand } = await runDeal(call, razorpay, 'COMPLETED');
    await db.insert(disputes).values({
      dealId: deal.id,
      raisedById: brand.user.id,
      subject: 'Late post',
      description: 'The post went up a day late.',
    });

    const res = await detail(deal.id);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.body;
    expect(body.deal.id).toBe(deal.id);
    expect(body.deal.status).toBe('COMPLETED');
    expect(body.contentLink).toBe(DRIVE_LINK);
    expect(body.contentUploads).toEqual([{ link: DRIVE_LINK, uploadedAt: NOW.toISOString() }]);
    expect(body.payments).toHaveLength(1);
    expect(body.payments[0]).toMatchObject({ type: 'COMMISSION', status: 'CAPTURED' });
    expect(body.payments[0].invoiceNumber).toMatch(/^VS\//);
    expect(
      body.directPayments.map((p: { stage: string; status: string }) => [p.stage, p.status]),
    ).toEqual([
      ['ADVANCE', 'CONFIRMED'],
      ['FINAL', 'CONFIRMED'],
    ]);
    expect(body.directPayments[0]).toMatchObject({
      amountPaise: deal.advancePaise,
      recordedAt: NOW.toISOString(),
      confirmedAt: NOW.toISOString(),
    });
    expect(body.directPayments[0].maskedVpa).toMatch(/^te•••@okaxis$/);
    expect(body.disputes).toEqual([
      expect.objectContaining({ subject: 'Late post', status: 'OPEN' }),
    ]);
    expect(body.emails.length).toBeGreaterThan(0);
    expect(body.events.map((e: { toStatus: string }) => e.toStatus)).toContain('COMPLETED');
    expect(body).not.toHaveProperty('adminActions');
    expect(body).not.toHaveProperty('allowedActions');
  });

  it('shows a payment the creator said did not arrive, with the reason', async () => {
    const call = http(app);
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout();
    const deal = await insertDeal(brand.user.id, 'COMMISSION_PAID', { creatorId: creator.user.id });
    const first = await recordPayment(call, brand, deal.id, 'ADVANCE', 'FIRSTUTR001');
    await notReceived(call, creator, first.body.directPayment.id, 'Nothing in my account');
    const second = await recordPayment(call, brand, deal.id, 'ADVANCE', 'SECONDUTR01');
    await confirmPayment(call, creator, second.body.directPayment.id);

    const res = await detail(deal.id);
    expect(
      res.body.directPayments.map(
        (p: { reference: string; status: string; disputeReason: string | null }) => [
          p.reference,
          p.status,
          p.disputeReason,
        ],
      ),
    ).toEqual([
      ['FIRSTUTR001', 'DISPUTED', 'Nothing in my account'],
      ['SECONDUTR01', 'CONFIRMED', null],
    ]);
  });

  it('shows a hidden deal too, marked hidden', async () => {
    const brand = await brandWithBilling();
    const deal = await insertDeal(brand.user.id, 'OPEN');
    await db.insert(ownerHiddenDeals).values({ dealId: deal.id, hiddenAt: NOW });
    const res = await detail(deal.id);
    expect(res.status).toBe(200);
    expect(res.body.deal.hidden).toBe(true);
  });

  it('answers 404 for an unknown or malformed id', async () => {
    for (const id of [randomUUID(), 'not-a-uuid']) {
      const res = await detail(id);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });
});

describe('privacy', () => {
  it('never puts a full UPI ID in the list or the deal page', async () => {
    const call = http(app);
    const { deal, creator } = await runDeal(call, razorpay, 'COMPLETED');
    const [saved] = await db
      .select({ vpa: users.payoutVpa })
      .from(users)
      .where(eq(users.id, creator.user.id));
    const fullVpa = saved!.vpa!;
    expect(fullVpa).toContain('@');

    const page = (await detail(deal.id)).body;
    // The deal page carries the payment records and the email bodies, so both are checked too.
    expect(page.directPayments.length).toBeGreaterThan(0);
    expect(page.emails.length).toBeGreaterThan(0);
    const bodies = [
      JSON.stringify((await list()).body),
      JSON.stringify((await list('?showHidden=true')).body),
      JSON.stringify(page),
    ];
    for (const text of bodies) {
      expect(text).not.toContain(fullVpa);
      expect(text).not.toContain('test.creator');
      expect(text).not.toContain('payer@okbank');
    }
  });
});
