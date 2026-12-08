import { computeBreakdown, ownerCsvFilename } from '@valueskins/shared';
import type { Express } from 'express';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { ownerHiddenDeals, payments } from '../../src/db/schema/index.js';
import { dealsCsv } from '../../src/owner/export.js';
import { createOwnerRazorpay } from '../../src/owner/razorpayData.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { createUserWithSession } from '../helpers/auth.js';
import { NOW, brandWithBilling, creatorWithPayout, http, insertDeal } from '../helpers/deals.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
const RAZORPAY = 'https://api.razorpay.com';
const server = setupServer();
let app: Express;
let owner: string;
let razorpayStatus = 200;

const BOM = '﻿';
const ago = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
const money = (rupees: number) => {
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
};

beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'bypass' });
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  razorpayStatus = 200;
  server.use(
    mswHttp.get(`${RAZORPAY}/v1/payments/:id`, () =>
      razorpayStatus === 200
        ? HttpResponse.json({
            id: 'pay_TEST000001',
            entity: 'payment',
            order_id: 'order_TEST000001',
            status: 'captured',
            amount: 88_500,
            currency: 'INR',
            fee: 2_050,
            tax: 313,
            email: 'payer@example.test',
            contact: '+910000000000',
          })
        : HttpResponse.json({ error: { code: 'SERVER_ERROR' } }, { status: razorpayStatus }),
    ),
  );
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

const get = (path: string, cookie: string | null = owner) =>
  http(app).get(`/api/owner/export/${path}`, cookie ?? undefined);

/** A tiny reader for the files this route writes: rows split on a carriage return and a new line, cells on commas (no quotes). */
function table(res: { text: string }) {
  const rows = res.text
    .replace(BOM, '')
    .split('\r\n')
    .filter((r) => r !== '')
    .map((r) => r.split(','));
  const header = rows[0]!;
  return {
    header,
    rows: rows.slice(1),
    cell: (row: string[], name: string) => row[header.indexOf(name)],
  };
}

describe('every download', () => {
  it('refuses anyone without an owner session', async () => {
    const brand = await brandWithBilling();
    const admin = await adminUser();
    for (const path of ['deals', 'months', 'creators', 'brands']) {
      for (const cookie of [null, admin.cookie, brand.cookie]) {
        expect((await get(path, cookie)).status, path).toBe(401);
      }
    }
  });

  it('refuses a bad query: an unknown field, a cursor, one date, a reversed range', async () => {
    for (const path of ['deals', 'months', 'creators', 'brands']) {
      expect((await get(`${path}?surprise=1`)).status, path).toBe(400);
      expect((await get(`${path}?cursor=abc`)).status, path).toBe(400);
      expect((await get(`${path}?from=2026-10-01`)).status, path).toBe(400);
      expect((await get(`${path}?from=2026-11-01&to=2026-10-01`)).status, path).toBe(400);
    }
    expect((await get('months?q=a')).status).toBe(400);
  });

  it('sends a CSV attachment named for the section and the range, never cached', async () => {
    const all = await get('deals');
    expect(all.status).toBe(200);
    expect(all.headers['content-type']).toMatch(/^text\/csv; charset=utf-8/);
    expect(all.headers['cache-control']).toBe('no-store');
    expect(all.headers['content-disposition']).toBe(
      `attachment; filename="${ownerCsvFilename('deals', null)}"`,
    );
    const ranged = await get('brands?from=2026-10-01&to=2026-10-31');
    expect(ranged.headers['content-disposition']).toBe(
      'attachment; filename="valueskins-brands-2026-10-01-2026-10-31.csv"',
    );
    expect(all.text.startsWith(BOM)).toBe(true);
  });
});

describe('the deals file', () => {
  it('has every column of the screen and every deal, not one page of 25', async () => {
    const brand = await brandWithBilling();
    for (let i = 0; i < 30; i += 1) await insertDeal(brand.user.id, 'OPEN');
    const res = await get('deals');
    const t = table(res);
    expect(t.header).toEqual([
      'Deal',
      'Title',
      'Hidden',
      'Status',
      'Brand username',
      'Brand name',
      'Billing name',
      'GSTIN',
      'Creator username',
      'Creator name',
      'Applications',
      'Budget',
      'Creator amount',
      'Advance',
      'Final',
      'ValueSkins fee',
      'GST',
      'Brand paid',
      'Razorpay fee',
      'Net',
      'Created',
      'Published',
      'Confirmed',
      'Fee paid',
      'Advance confirmed',
      'Completed',
      'Invoices',
    ]);
    expect(t.rows).toHaveLength(30);
  });

  it('writes amounts in rupees with two decimals and no symbol, and dates in India Standard Time', async () => {
    const brand = await brandWithBilling({ username: 'bigbrand' });
    const creator = await creatorWithPayout('ACTIVE', { username: 'topcreator' });
    await insertDeal(brand.user.id, 'COMPLETED', {
      ...money(10_000),
      creatorId: creator.user.id,
      title: 'Kurta reel',
      commissionPaidAt: new Date('2026-09-30T18:45:00Z'),
      createdAt: new Date('2026-09-30T18:29:00Z'),
    });
    const t = table(await get('deals'));
    const row = t.rows[0]!;
    expect(t.cell(row, 'Deal')).toMatch(/^T\d{7}$/);
    expect(t.cell(row, 'Status')).toBe('Completed');
    expect(t.cell(row, 'Brand username')).toBe('bigbrand');
    expect(t.cell(row, 'Creator username')).toBe('topcreator');
    expect(t.cell(row, 'Budget')).toBe('10000.00');
    expect(t.cell(row, 'ValueSkins fee')).toBe('750.00');
    expect(t.cell(row, 'GST')).toBe('135.00');
    expect(t.cell(row, 'Brand paid')).toBe('885.00');
    expect(t.cell(row, 'Created')).toBe('2026-09-30');
    expect(t.cell(row, 'Fee paid')).toBe('2026-10-01');
    expect(t.cell(row, 'Published')).toBe('2026-10-09');
    expect(JSON.stringify(row)).not.toContain('₹');
  });

  it('keeps a draft with no money as empty cells and escapes a formula in a title', async () => {
    const brand = await brandWithBilling();
    await insertDeal(brand.user.id, 'DRAFT', { title: '=HYPERLINK("x")' });
    const res = await get('deals');
    expect(res.text).toContain(`"'=HYPERLINK(""x"")"`);
    const row = res.text.replace(BOM, '').split('\r\n')[1]!;
    expect(row).toContain(',Draft,');
  });

  it('leaves hidden deals out, and flags them when Show hidden deals is on', async () => {
    const brand = await brandWithBilling();
    const shown = await insertDeal(brand.user.id, 'OPEN');
    const hidden = await insertDeal(brand.user.id, 'OPEN');
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: ago(1) });
    const without = table(await get('deals'));
    expect(without.rows.map((r) => r[0])).toEqual([shown.shortId]);
    const withHidden = table(await get('deals?showHidden=true'));
    expect(withHidden.rows).toHaveLength(2);
    const flags = Object.fromEntries(
      withHidden.rows.map((r) => [r[0], withHidden.cell(r, 'Hidden')]),
    );
    expect(flags).toEqual({ [shown.shortId]: 'No', [hidden.shortId]: 'Yes' });
  });

  it('follows the status, search and range filters of the screen', async () => {
    const brand = await brandWithBilling({ username: 'findme' });
    const other = await brandWithBilling({ username: 'someoneelse' });
    const match = await insertDeal(brand.user.id, 'COMPLETED', { createdAt: ago(2) });
    await insertDeal(brand.user.id, 'OPEN', { createdAt: ago(2) });
    await insertDeal(other.user.id, 'COMPLETED', { createdAt: ago(2) });
    await insertDeal(brand.user.id, 'COMPLETED', { createdAt: ago(60) });
    const res = await get('deals?status=COMPLETED&q=findme&from=2026-10-01&to=2026-10-09');
    expect(table(res).rows.map((r) => r[0])).toEqual([match.shortId]);
  });

  it('writes the word Unavailable, never 0, for a Razorpay fee that could not be loaded', async () => {
    const brand = await brandWithBilling();
    const deal = await insertDeal(brand.user.id, 'COMPLETED', {
      ...money(10_000),
      commissionPaidAt: ago(3),
    });
    await db.insert(payments).values({
      dealId: deal.id,
      type: 'COMMISSION',
      amountPaise: 88_500,
      razorpayOrderId: 'order_TEST000001',
      razorpayPaymentId: 'pay_TEST000001',
      status: 'CAPTURED',
      capturedAt: ago(3),
      razorpayFeePaise: null,
      razorpayTaxPaise: null,
    });
    razorpayStatus = 500;
    let t = table(await get('deals'));
    expect(t.cell(t.rows[0]!, 'Razorpay fee')).toBe('Unavailable');
    expect(t.cell(t.rows[0]!, 'Net')).toBe('Unavailable');
    razorpayStatus = 200;
    t = table(await get('deals'));
    expect(t.cell(t.rows[0]!, 'Razorpay fee')).toBe('20.50');
    expect(t.cell(t.rows[0]!, 'Net')).toBe('729.50');
  });

  it('refuses a file larger than the limit with a plain message', async () => {
    const brand = await brandWithBilling();
    for (let i = 0; i < 3; i += 1) await insertDeal(brand.user.id, 'OPEN');
    const razorpay = createOwnerRazorpay({
      env,
      now: () => NOW,
      clientOptions: { baseDelayMs: 0, sleep: async () => {} },
    });
    await expect(dealsCsv({}, razorpay, 2)).rejects.toMatchObject({
      code: 'EXPORT_TOO_LARGE',
      status: 413,
    });
    await expect(dealsCsv({}, razorpay, 3)).resolves.toContain('Deal,');
  });
});

describe('the months file', () => {
  it('lists the months newest first with the screen columns, and leaves hidden deals out', async () => {
    const brand = await brandWithBilling();
    await insertDeal(brand.user.id, 'COMPLETED', {
      ...money(10_000),
      commissionPaidAt: new Date('2026-09-10T06:00:00Z'),
    });
    await insertDeal(brand.user.id, 'COMPLETED', {
      ...money(20_000),
      commissionPaidAt: new Date('2026-10-02T06:00:00Z'),
    });
    const hidden = await insertDeal(brand.user.id, 'COMPLETED', {
      ...money(50_000),
      commissionPaidAt: new Date('2026-10-03T06:00:00Z'),
    });
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: ago(1) });
    const t = table(await get('months'));
    expect(t.header).toEqual([
      'Month',
      'Deals with fee paid',
      'Total deal value',
      'Creators earned',
      'Revenue',
      'GST',
      'Razorpay fees',
      'Net',
    ]);
    expect(t.rows.map((r) => r[0])).toEqual(['2026-10', '2026-09']);
    expect(t.cell(t.rows[0]!, 'Deals with fee paid')).toBe('1');
    expect(t.cell(t.rows[0]!, 'Total deal value')).toBe('20000.00');
    expect(t.cell(t.rows[1]!, 'Total deal value')).toBe('10000.00');
  });
});

describe('the creators and brands files', () => {
  it('lists every creator with the screen columns, and no UPI ID, only whether one is saved', async () => {
    const saved = await creatorWithPayout('ACTIVE', { username: 'withupi', city: 'Pune' });
    await creatorWithPayout(null, { username: 'noupi', city: 'Delhi' });
    await createUserWithSession({ role: 'CREATOR', username: 'gone', deletedAt: new Date() });
    const res = await get('creators');
    const t = table(res);
    expect(t.header).toEqual([
      'Username',
      'Name',
      'Email',
      'Email verified',
      'City',
      'Age',
      'Gender',
      'Followers',
      'Account type',
      'Joined',
      'Onboarding',
      'Last active',
      'UPI ID saved',
      'Applications sent',
      'Deals confirmed',
      'Deals completed',
      'Total earned',
      'Still owed',
    ]);
    expect(t.rows).toHaveLength(2);
    const flags = Object.fromEntries(t.rows.map((r) => [r[0], t.cell(r, 'UPI ID saved')]));
    expect(flags).toEqual({ withupi: 'Yes', noupi: 'No' });
    const lower = res.text.toLowerCase();
    expect(lower).not.toContain(saved.user.payoutVpa!.toLowerCase());
    expect(lower).not.toContain('@okaxis');
    expect(lower).not.toContain('vpa');
    expect(lower).not.toContain('pan');
    expect(lower).not.toContain('ifsc');
    expect(lower).not.toContain('bank account');
  });

  it('follows the city and onboarding filters and the range of the sign-up date', async () => {
    await creatorWithPayout('ACTIVE', { username: 'punecreator', city: ' pune ' });
    await creatorWithPayout('ACTIVE', { username: 'delhicreator', city: 'Delhi' });
    await creatorWithPayout('ACTIVE', {
      username: 'oldcreator',
      city: 'Pune',
      createdAt: new Date('2026-01-05T00:00:00Z'),
    });
    const res = await get('creators?city=Pune&from=2026-10-01&to=2026-10-31');
    expect(table(res).rows).toHaveLength(0);
    const open = await get('creators?city=Pune');
    expect(
      table(open)
        .rows.map((r) => r[0])
        .sort(),
    ).toEqual(['oldcreator', 'punecreator']);
  });

  it('lists every brand with the screen columns, its figures leaving hidden deals out', async () => {
    const brand = await brandWithBilling({ username: 'bigbrand' });
    await insertDeal(brand.user.id, 'COMPLETED', {
      ...money(10_000),
      commissionPaidAt: ago(3),
    });
    const hidden = await insertDeal(brand.user.id, 'COMPLETED', {
      ...money(50_000),
      commissionPaidAt: ago(3),
    });
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: ago(1) });
    const t = table(await get('brands'));
    expect(t.header).toEqual([
      'Username',
      'Name',
      'Email',
      'Email verified',
      'Billing name',
      'Billing state',
      'GSTIN',
      'Website',
      'Joined',
      'Onboarding',
      'Last active',
      'Deals posted',
      'Fee paid',
      'Completed',
      'Cancelled',
      'Total spend',
      'ValueSkins fees paid',
    ]);
    const row = t.rows.find((r) => r[0] === 'bigbrand')!;
    expect(t.cell(row, 'Fee paid')).toBe('1');
    expect(t.cell(row, 'Total spend')).toBe('10000.00');
    expect(t.cell(row, 'ValueSkins fees paid')).toBe('885.00');
  });

  it('escapes a name that starts like a formula and one with a comma', async () => {
    await brandWithBilling({ username: 'formulabrand', name: '=cmd|calc' });
    await brandWithBilling({ username: 'commabrand', name: 'Acme, Inc.' });
    const res = await get('brands');
    expect(res.text).toContain("'=cmd|calc");
    expect(res.text).toContain('"Acme, Inc."');
  });
});

describe('the limiter', () => {
  it('lets the owner download many times an hour and answers 429 with Retry-After past 30', async () => {
    let last = 200;
    let retryAfter: string | undefined;
    for (let i = 0; i < 31; i += 1) {
      const res = await get('months');
      last = res.status;
      retryAfter = res.headers['retry-after'];
      if (last === 429) break;
    }
    expect(last).toBe(429);
    expect(retryAfter).toBeDefined();
    // The owner's other pages are not slowed by it.
    expect((await http(app).get('/api/owner/summary', owner)).status).toBe(200);
  });
});
