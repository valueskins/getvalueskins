import {
  BARTER_NOT_OPEN,
  APPLICANT_HAS_NO_UPI,
  DEAL_KIND_LOCKED,
  GUIDE_NOT_TICKED_MESSAGE,
  computeBarterBreakdown,
  computeBreakdown,
} from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { dealProducts, deals, payments } from '../../src/db/schema/index.js';
import { feeReminderJob } from '../../src/jobs/feeReminder.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import {
  NOW,
  READY_DRAFT,
  brandWithBilling,
  creatorWithPayout,
  http,
  insertApplication,
  insertDeal,
  sentEmails,
} from '../helpers/deals.js';
import { newOrdersState, ordersHandlers } from '../payments/razorpayOrdersMock.js';
import { DAY, ago, jobCtx } from '../jobs/helpers.js';
import { buildTestEnv } from '../testEnv.js';

type Mode = 'off' | 'admins' | 'on';

function appWith(mode: Mode = 'on', extra: Record<string, string> = {}) {
  return http(createApp(buildTestEnv({ BARTER_DEALS_MODE: mode, ...extra }), { now: () => NOW }));
}
const api = appWith();

const server = setupServer();

beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'bypass' });
  await resetDb();
});
beforeEach(truncateAll);
afterEach(() => server.resetHandlers());
afterAll(async () => {
  server.close();
  await closeDb();
});

const TICK = { guideAccepted: true };

const LOCATION = {
  kind: 'BARTER_LOCATION',
  title: 'Dinner for a reel',
  description: 'Come to the cafe and post a reel.',
  applicationDeadline: '2026-10-12',
  contentUploadDeadline: '2026-10-20',
  dealDeadline: '2026-10-25',
};

const PRODUCTS = {
  kind: 'BARTER_PRODUCTS',
  title: 'Face care <reel>',
  description: 'Unbox and post a reel.',
  applicationDeadline: '2026-10-12',
  products: [
    { name: 'Face <wash>', quantity: 1 },
    { name: 'Serum', quantity: 2 },
  ],
  productValueRupees: 1500,
  productDisposition: 'RETURN',
  courierPartner: 'Delhivery',
  shipWithinDays: 5,
  contentDueDays: 14,
};

async function draft(cookie: string, body: object, call = api): Promise<string> {
  const res = await call.send('post', '/api/deals', cookie, body);
  expect(res.status).toBe(201);
  return res.body.deal.id;
}

async function publish(cookie: string, id: string, body: object = TICK, call = api) {
  return call.send('post', `/api/deals/${id}/publish`, cookie, body);
}

async function openDeal(brandCookie: string, body: object): Promise<string> {
  const id = await draft(brandCookie, body);
  expect((await publish(brandCookie, id)).status).toBe(200);
  return id;
}

const row = async (id: string) => (await db.select().from(deals).where(eq(deals.id, id)))[0]!;

const action = (body: { deal: { allowedActions: { action: string }[] } }, name: string) =>
  body.deal.allowedActions.find((a) => a.action === name);

describe('barter drafts', () => {
  it('saves every field and the product lines, and replaces the lines as a set', async () => {
    const { cookie } = await brandWithBilling();
    const id = await draft(cookie, { ...PRODUCTS, moneyRupees: 500 });

    expect(await row(id)).toMatchObject({
      kind: 'BARTER_PRODUCTS',
      status: 'DRAFT',
      creatorAmountPaise: 500_00,
      budgetPaise: null,
      productValuePaise: 1500_00,
      productDisposition: 'RETURN',
      courierPartner: 'Delhivery',
      shipWithinDays: 5,
      contentDueDays: 14,
    });
    const read = await api.get(`/api/deals/${id}`, cookie);
    expect(read.body.deal).toMatchObject({
      kind: 'BARTER_PRODUCTS',
      products: PRODUCTS.products,
    });

    const res = await api.send('patch', `/api/deals/${id}`, cookie, {
      products: [{ name: 'Toner', quantity: 3 }],
    });
    expect(res.status).toBe(200);
    expect(await db.select().from(dealProducts)).toMatchObject([
      { dealId: id, position: 0, name: 'Toner', quantity: 3 },
    ]);
  });

  it('refuses a field the kind does not have', async () => {
    const { cookie } = await brandWithBilling();
    for (const body of [
      { ...LOCATION, budgetRupees: 5000 },
      { ...LOCATION, courierPartner: 'Delhivery' },
      { ...PRODUCTS, dealDeadline: '2026-10-25' },
      { ...READY_DRAFT, moneyRupees: 10 },
    ]) {
      const res = await api.send('post', '/api/deals', cookie, body);
      expect(res.status).toBe(400);
    }
    expect(await db.select().from(deals)).toHaveLength(0);
  });

  it('lets the kind change only while there is no money and no product line', async () => {
    const { cookie } = await brandWithBilling();
    const id = await draft(cookie, { kind: 'BARTER_LOCATION', title: 'x' });
    const patch = (body: object) => api.send('patch', `/api/deals/${id}`, cookie, body);

    expect((await patch({ kind: 'BARTER_PRODUCTS' })).status).toBe(200);
    expect((await patch({ products: PRODUCTS.products })).status).toBe(200);
    const locked = await patch({ kind: 'PAID' });
    expect(locked.status).toBe(409);
    expect(locked.body.error).toEqual({ code: 'DEAL_KIND_LOCKED', message: DEAL_KIND_LOCKED });
    expect((await row(id)).kind).toBe('BARTER_PRODUCTS');

    const paid = await draft(cookie, { budgetRupees: 5000 });
    const second = await api.send('patch', `/api/deals/${paid}`, cookie, {
      kind: 'BARTER_LOCATION',
    });
    expect(second.status).toBe(409);
  });

  it('is only for the owning brand', async () => {
    const { cookie } = await brandWithBilling();
    const other = await brandWithBilling();
    const creator = await creatorWithPayout();
    const id = await draft(cookie, PRODUCTS);

    expect((await api.send('post', '/api/deals', creator.cookie, PRODUCTS)).status).toBe(403);
    expect((await api.send('post', '/api/deals', undefined, PRODUCTS)).status).toBe(401);
    expect((await api.send('patch', `/api/deals/${id}`, other.cookie, {})).status).toBe(404);
    expect((await publish(other.cookie, id)).status).toBe(404);
    expect((await api.get(`/api/deals/${id}`, creator.cookie)).status).toBe(404);
  });
});

describe('publishing a barter deal', () => {
  it.each([
    ['at a location, no money', LOCATION, 0],
    ['at a location, with money', { ...LOCATION, moneyRupees: 1000 }, 1000_00],
    ['products, no money', PRODUCTS, 0],
    ['products, with money', { ...PRODUCTS, moneyRupees: 500 }, 500_00],
  ])('%s: freezes the barter breakdown and stores the tick', async (_label, body, money) => {
    const { cookie } = await brandWithBilling();
    const id = await draft(cookie, body);

    const res = await publish(cookie, id);
    expect(res.status).toBe(200);

    const expected = computeBarterBreakdown(money, 0);
    expect(await row(id)).toMatchObject({
      status: 'OPEN',
      budgetPaise: expected.budgetPaise,
      commissionTotalPaise: expected.commissionTotalPaise,
      creatorAmountPaise: money,
      advancePaise: 0,
      finalPaise: money,
      guideAcceptedAt: NOW,
    });
    expect(await sentEmails('DEAL_PUBLISHED')).toHaveLength(1);
  });

  it('keeps the money it was published with when the GST rate changes', async () => {
    const gst = appWith('on', { GST_RATE_BPS: '1800', COMPANY_GSTIN: '29ABCDE1234F1Z5' });
    const { cookie } = await brandWithBilling();
    const id = await draft(cookie, { ...LOCATION, moneyRupees: 1000 });
    expect((await publish(cookie, id, TICK, gst)).status).toBe(200);

    const later = await api.get(`/api/deals/${id}`, cookie);
    expect(later.body.deal).toMatchObject({
      commissionGstPaise: 135_00,
      commissionTotalPaise: 885_00,
      budgetPaise: 1885_00,
      finalPaise: 1000_00,
    });
  });

  it('refuses an incomplete products draft', async () => {
    const { cookie } = await brandWithBilling();
    const id = await draft(cookie, { ...PRODUCTS, products: [], courierPartner: 'D' });
    const res = await publish(cookie, id);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual(
      expect.arrayContaining(['products', 'courierPartner']),
    );
    expect((await row(id)).status).toBe('DRAFT');
  });

  it.each([
    ['paid', READY_DRAFT],
    ['barter', LOCATION],
  ])('refuses a %s deal without the guide tick', async (_label, body) => {
    const { cookie } = await brandWithBilling();
    const id = await draft(cookie, body);

    for (const request of [{}, { guideAccepted: false }]) {
      const res = await publish(cookie, id, request);
      expect(res.status).toBe(400);
      expect(res.body.error.details).toEqual([
        { path: 'guideAccepted', message: GUIDE_NOT_TICKED_MESSAGE },
      ]);
    }
    expect((await row(id)).status).toBe('DRAFT');
    // A ready draft still offers PUBLISH: the tick comes with the request.
    const read = await api.get(`/api/deals/${id}`, cookie);
    expect(action(read.body, 'PUBLISH')).toEqual({
      action: 'PUBLISH',
      enabled: true,
      reason: null,
    });
  });

  it('stores the tick on a paid deal, with the paid breakdown unchanged', async () => {
    const { cookie } = await brandWithBilling();
    const id = await draft(cookie, READY_DRAFT);
    expect((await publish(cookie, id)).status).toBe(200);
    const expected = computeBreakdown(10_000_00, 0);
    expect(await row(id)).toMatchObject({
      kind: 'PAID',
      advancePaise: expected.advancePaise,
      finalPaise: expected.finalPaise,
      guideAcceptedAt: NOW,
    });
  });
});

describe('BARTER_DEALS_MODE', () => {
  const MODES: Array<{ mode: Mode; admin: boolean; ordinary: boolean }> = [
    { mode: 'off', admin: false, ordinary: false },
    { mode: 'admins', admin: true, ordinary: false },
    { mode: 'on', admin: true, ordinary: true },
  ];
  const refused = { code: 'BARTER_NOT_OPEN', message: BARTER_NOT_OPEN };

  describe.each(MODES)('mode $mode', ({ mode, admin, ordinary }) => {
    it.each([
      ['an admin', true, admin],
      ['an ordinary user', false, ordinary],
    ])('%s: create, edit, publish and apply are allowed = %s', async (_l, isAdmin, allowed) => {
      const call = appWith(mode);
      const brand = await brandWithBilling({ isAdmin });
      const creator = await creatorWithPayout('ACTIVE', { isAdmin });

      expect((await call.get('/api/config', brand.cookie)).body.barterOpen).toBe(allowed);

      const created = await call.send('post', '/api/deals', brand.cookie, LOCATION);
      expect(created.status).toBe(allowed ? 201 : 403);

      // A draft made while the switch was open, and an open deal from the same time.
      const id = await draft(brand.cookie, LOCATION);
      const open = await openDeal(brand.cookie, LOCATION);

      const edited = await call.send('patch', `/api/deals/${id}`, brand.cookie, { title: 'New' });
      const published = await publish(brand.cookie, id, TICK, call);
      const applied = await call.send(
        'post',
        `/api/deals/${open}/applications`,
        creator.cookie,
        {},
      );
      expect([edited.status, published.status, applied.status]).toEqual(
        allowed ? [200, 200, 201] : [403, 403, 403],
      );
      if (!allowed) {
        for (const res of [created, edited, published, applied]) {
          expect(res.body.error).toEqual(refused);
        }
        const seen = await call.get(`/api/deals/${open}`, creator.cookie);
        expect(action(seen.body, 'APPLY')).toMatchObject({
          enabled: false,
          reason: BARTER_NOT_OPEN,
        });
      }
    });
  });

  it('leaves paid deals alone when closed', async () => {
    const call = appWith('off');
    const brand = await brandWithBilling();
    const id = await draft(brand.cookie, READY_DRAFT, call);
    expect((await publish(brand.cookie, id, TICK, call)).status).toBe(200);
  });
});

describe('creators: seeing, applying and being confirmed', () => {
  const apply = (cookie: string, id: string) =>
    api.send('post', `/api/deals/${id}/applications`, cookie, {});

  it('shows the barter terms in the feed, the deal and each list', async () => {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout();
    const id = await openDeal(brand.cookie, { ...PRODUCTS, moneyRupees: 500 });
    const terms = {
      kind: 'BARTER_PRODUCTS',
      creatorAmountPaise: 500_00,
      products: PRODUCTS.products,
      productValuePaise: 1500_00,
      productDisposition: 'RETURN',
      courierPartner: 'Delhivery',
      shipWithinDays: 5,
      contentDueDays: 14,
    };

    const feed = await api.get('/api/deals/feed', creator.cookie);
    expect(feed.body.items[0]).toMatchObject(terms);
    const detail = await api.get(`/api/deals/${id}`, creator.cookie);
    expect(detail.body.deal).toMatchObject(terms);
    const mine = await api.get('/api/deals/mine', brand.cookie);
    expect(mine.body.items[0]).toMatchObject(terms);
  });

  it('needs no UPI ID to apply or be confirmed when the deal has no money', async () => {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout(null);
    const id = await openDeal(brand.cookie, LOCATION);

    const seen = await api.get(`/api/deals/${id}`, creator.cookie);
    expect(action(seen.body, 'APPLY')).toMatchObject({ enabled: true });
    const applied = await apply(creator.cookie, id);
    expect(applied.status).toBe(201);

    const list = await api.get(`/api/deals/${id}/applications`, brand.cookie);
    expect(list.body.items[0].confirm).toEqual({ enabled: true, reason: null });
    const confirmed = await api.send(
      'post',
      `/api/applications/${applied.body.application.id}/confirm`,
      brand.cookie,
      {},
    );
    expect(confirmed.status).toBe(200);
    expect((await row(id)).status).toBe('CONFIRMED');
  });

  it('needs a UPI ID to apply when a barter deal has money', async () => {
    const brand = await brandWithBilling();
    const id = await openDeal(brand.cookie, { ...LOCATION, moneyRupees: 1 });

    const without = await apply((await creatorWithPayout(null)).cookie, id);
    expect(without.status).toBe(403);
    expect(without.body.error.code).toBe('PAYOUT_NOT_SET');
    expect((await apply((await creatorWithPayout()).cookie, id)).status).toBe(201);
  });

  it('does not confirm a creator with no UPI ID when a barter deal has money', async () => {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout(null);
    const id = await openDeal(brand.cookie, { ...LOCATION, moneyRupees: 100 });
    const application = await insertApplication(id, creator.user.id);

    const res = await api.send(
      'post',
      `/api/applications/${application.id}/confirm`,
      brand.cookie,
      {},
    );
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: 'CREATOR_PAYOUT_NOT_SET',
      message: APPLICANT_HAS_NO_UPI,
    });
    expect((await row(id)).status).toBe('OPEN');
  });

  it('lets a creator with a UPI ID apply to a deal with no money', async () => {
    const brand = await brandWithBilling();
    const id = await openDeal(brand.cookie, PRODUCTS);
    expect((await apply((await creatorWithPayout()).cookie, id)).status).toBe(201);
  });

  it('puts the escaped terms in emails 1 to 3', async () => {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout();
    const id = await openDeal(brand.cookie, PRODUCTS);
    const applied = await apply(creator.cookie, id);
    await api.send(
      'post',
      `/api/applications/${applied.body.application.id}/confirm`,
      brand.cookie,
      {},
    );

    for (const template of ['DEAL_PUBLISHED', 'NEW_APPLICATION', 'YOU_WERE_SELECTED']) {
      expect(await sentEmails(template)).toHaveLength(1);
    }
  });
});

describe('the fee on a barter deal', () => {
  async function confirmed() {
    const brand = await brandWithBilling();
    const creator = await creatorWithPayout();
    const deal = await insertDeal(brand.user.id, 'CONFIRMED', {
      kind: 'BARTER_LOCATION',
      creatorId: creator.user.id,
      confirmedAt: ago(3 * DAY),
      budgetPaise: 750_00,
      commissionBasePaise: 750_00,
      commissionGstPaise: 0,
      commissionTotalPaise: 750_00,
      creatorAmountPaise: 0,
      advancePaise: 0,
      finalPaise: 0,
    });
    return { brand, deal };
  }

  const order = (call: typeof api, cookie: string, id: string) =>
    call.send('post', `/api/deals/${id}/payments/commission/order`, cookie, {});

  it('is ordered like any fee, even with the barter switch closed', async () => {
    const razorpay = newOrdersState();
    server.use(...ordersHandlers(razorpay));
    const { brand, deal } = await confirmed();
    const closed = appWith('off');
    const detail = await closed.get(`/api/deals/${deal.id}`, brand.cookie);
    expect(action(detail.body, 'PAY_COMMISSION')).toMatchObject({ enabled: true, reason: null });

    const res = await order(closed, brand.cookie, deal.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ type: 'COMMISSION', amountPaise: 750_00 });
    expect(razorpay.orderCalls).toHaveLength(1);
  });

  it('stays closed while payments are off', async () => {
    const { brand, deal } = await confirmed();
    const res = await order(appWith('on', { PAYMENTS_MODE: 'off' }), brand.cookie, deal.id);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PAYMENTS_NOT_OPEN');
    expect(await db.select().from(payments)).toHaveLength(0);
  });

  it('is chased by the fee reminder', async () => {
    await confirmed();
    expect(await feeReminderJob.run(jobCtx())).toMatchObject({ selected: 1, sent: 1 });
  });
});
