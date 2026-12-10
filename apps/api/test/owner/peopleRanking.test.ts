import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { ownerHiddenDeals } from '../../src/db/schema/index.js';
import { encodeCursor } from '../../src/deals/cursor.js';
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
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
/** An instant written as India Standard Time wall-clock time. */
const ist = (wallClock: string) => new Date(`${wallClock}+05:30`);

beforeAll(async () => {
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  app = createApp(env, { now: () => NOW });
  owner = await ownerSessionCookie(env, NOW);
});
afterAll(closeDb);

const get = (path: string) => http(app).get(path, owner);
type Row = { id: string; username: string; dealsCompleted?: number; totalSpendPaise?: number };

/** Every row of a list, following the cursor to the end. */
async function allPages(path: string): Promise<Row[]> {
  const rows: Row[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 10; page += 1) {
    const sep = path.includes('?') ? '&' : '?';
    const res = await get(cursor ? `${path}${sep}cursor=${cursor}` : path);
    expect(res.status).toBe(200);
    rows.push(...res.body.items);
    cursor = res.body.nextCursor;
    if (!cursor) break;
  }
  return rows;
}

const CREATOR_AMOUNT = breakdownColumns().creatorAmountPaise!;

/** Three ranked creators among 26 with no deals, so the ranking spans two pages. */
async function rankedCreators() {
  const brand = await brandWithBilling();
  const make = (username: string) => creatorWithPayout('ACTIVE', { username, createdAt: ago(5) });
  const top = await make('topcreator');
  const middle = await make('middlecreator');
  const low = await make('lowcreator');
  const completed = (creatorId: string) =>
    insertDeal(brand.user.id, 'COMPLETED', { creatorId, commissionPaidAt: NOW });
  for (let i = 0; i < 3; i += 1) await completed(top.user.id);
  for (let i = 0; i < 2; i += 1) await completed(middle.user.id);
  await completed(low.user.id);
  // A hidden completed deal never counts, and a deal still in progress is not earned yet.
  const hidden = await completed(low.user.id);
  await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
  await insertDeal(brand.user.id, 'ADVANCE_PAID', {
    creatorId: low.user.id,
    commissionPaidAt: NOW,
  });
  // A big barter deal ranks the low creator first when only location deals are asked for.
  await insertBarterDeal(brand.user.id, 'BARTER_LOCATION', 'COMPLETED', 50_000, {
    creatorId: low.user.id,
    commissionPaidAt: NOW,
  });
  for (let i = 0; i < 26; i += 1) await make(`plain${i}`);
  return { brand, top, middle, low };
}

describe('ranking the creators list', () => {
  it('ranks every creator by earned across pages, ties by newest, hidden deals left out', async () => {
    const { top, middle, low } = await rankedCreators();
    const rows = await allPages('/api/owner/creators?sort=earned&kind=PAID');
    expect(rows).toHaveLength(29);
    expect(new Set(rows.map((r) => r.id)).size).toBe(29);
    expect(rows.slice(0, 3).map((r) => r.id)).toEqual([top.user.id, middle.user.id, low.user.id]);
    expect(rows[0]).toMatchObject({ totalEarnedPaise: 3 * CREATOR_AMOUNT, dealsCompleted: 3 });
    // The creators with nothing earned follow, newest first, as the default order has them.
    const rest = rows.slice(3).map((r) => r.id);
    expect(rest).toEqual([...rest].sort().reverse());
  });

  it('ranks by deals completed, and follows the deal type', async () => {
    const { top, low } = await rankedCreators();
    const completed = await allPages('/api/owner/creators?sort=completed');
    // All types: the low creator has 1 normal and 1 barter deal completed, the middle one 2.
    expect(completed[0]!.id).toBe(top.user.id);
    const location = await allPages('/api/owner/creators?sort=earned&kind=BARTER_LOCATION');
    expect(location[0]!.id).toBe(low.user.id);
    expect(location[1]!).toMatchObject({ totalEarnedPaise: 0 });
  });

  it('keeps newest first without a sort, as the CSV file does', async () => {
    await rankedCreators();
    const newest = await allPages('/api/owner/creators');
    const ids = newest.map((r) => r.id);
    expect(ids).toEqual([...ids].sort().reverse());
    const csv = await get('/api/owner/export/creators');
    expect(csv.status).toBe(200);
    expect((await get('/api/owner/export/creators?sort=earned')).status).toBe(400);
  });

  it('refuses an unknown sort, and a ranked page asked with a cursor of the newest order', async () => {
    const { top } = await rankedCreators();
    expect((await get('/api/owner/creators?sort=spend')).status).toBe(400);
    expect((await get('/api/owner/brands?sort=earned')).status).toBe(400);
    const plain = encodeCursor({ i: top.user.id });
    expect((await get(`/api/owner/creators?sort=earned&cursor=${plain}`)).status).toBe(400);
  });
});

describe('ranking the brands list', () => {
  it('ranks every brand by spend on fee-paid deals, following the deal type', async () => {
    const big = await brandWithBilling({ username: 'bigbrand', createdAt: ago(9) });
    const small = await brandWithBilling({ username: 'smallbrand', createdAt: ago(8) });
    const barter = await brandWithBilling({ username: 'barterbrand', createdAt: ago(7) });
    for (let i = 0; i < 3; i += 1) {
      await insertDeal(big.user.id, 'COMPLETED', { commissionPaidAt: NOW });
    }
    await insertDeal(small.user.id, 'APPROVED', { commissionPaidAt: NOW });
    await insertDeal(small.user.id, 'OPEN');
    const hidden = await insertDeal(small.user.id, 'COMPLETED', { commissionPaidAt: NOW });
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
    await insertBarterDeal(barter.user.id, 'BARTER_PRODUCTS', 'COMPLETED', 0, {
      commissionPaidAt: NOW,
    });
    for (let i = 0; i < 25; i += 1) await brandWithBilling({ createdAt: ago(1) });

    const rows = await allPages('/api/owner/brands?sort=spend');
    expect(rows).toHaveLength(28);
    expect(rows.slice(0, 3).map((r) => r.username)).toEqual([
      'bigbrand',
      'smallbrand',
      'barterbrand',
    ]);
    expect(rows[1]!.totalSpendPaise).toBe(breakdownColumns().budgetPaise);
    const products = await allPages('/api/owner/brands?sort=spend&kind=BARTER_PRODUCTS');
    expect(products[0]!.username).toBe('barterbrand');
  });
});

describe('the sign-ups series and the brands that posted', () => {
  it('counts sign-ups a day for a short range and a month for all time, deleted left out', async () => {
    await creatorWithPayout('ACTIVE', { createdAt: ist('2026-10-02T10:00:00') });
    await creatorWithPayout('ACTIVE', { createdAt: ist('2026-10-02T23:00:00') });
    await creatorWithPayout('ACTIVE', {
      createdAt: ist('2026-10-03T10:00:00'),
      deletedAt: NOW,
    });
    await brandWithBilling({ createdAt: ist('2026-10-04T10:00:00') });
    await creatorWithPayout('ACTIVE', { createdAt: ist('2025-01-15T10:00:00') });

    const week = await get('/api/owner/users/summary?from=2026-10-01&to=2026-10-05');
    expect(week.body.series).toEqual({
      bucket: 'day',
      points: [
        { start: '2026-10-01', creators: 0, brands: 0 },
        { start: '2026-10-02', creators: 2, brands: 0 },
        { start: '2026-10-03', creators: 0, brands: 0 },
        { start: '2026-10-04', creators: 0, brands: 1 },
        { start: '2026-10-05', creators: 0, brands: 0 },
      ],
    });

    const all = await get('/api/owner/users/summary');
    expect(all.body.series.bucket).toBe('month');
    expect(all.body.series.points[0]).toEqual({ start: '2025-01', creators: 1, brands: 0 });
    const total = all.body.series.points.reduce(
      (n: number, p: { creators: number }) => n + p.creators,
      0,
    );
    expect(total).toBe(all.body.creators.total);
  });

  it('has no points when nobody has signed up', async () => {
    const res = await get('/api/owner/users/summary');
    expect(res.body.series).toEqual({ bucket: 'month', points: [] });
    expect(res.body.brands.postedDeal).toBe(0);
  });

  it('counts the brands with a published deal that is not hidden, of every deal type', async () => {
    const posted = await brandWithBilling();
    const barter = await brandWithBilling();
    const draftOnly = await brandWithBilling();
    const hiddenOnly = await brandWithBilling();
    await insertDeal(posted.user.id, 'OPEN');
    await insertBarterDeal(barter.user.id, 'BARTER_LOCATION', 'OPEN', 0);
    await insertDeal(draftOnly.user.id, 'DRAFT');
    const hidden = await insertDeal(hiddenOnly.user.id, 'OPEN');
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
    const res = await get('/api/owner/users/summary');
    expect(res.body.brands.total).toBe(4);
    expect(res.body.brands.postedDeal).toBe(2);
  });
});

describe('one person’s deals for the drawers', () => {
  it('lists only the deals of one creator or one brand, following the deal type', async () => {
    const brand = await brandWithBilling();
    const other = await brandWithBilling();
    const creator = await creatorWithPayout('ACTIVE');
    const mine = await insertDeal(brand.user.id, 'COMPLETED', {
      creatorId: creator.user.id,
      commissionPaidAt: NOW,
    });
    const barter = await insertBarterDeal(brand.user.id, 'BARTER_LOCATION', 'COMPLETED', 0, {
      creatorId: creator.user.id,
      commissionPaidAt: NOW,
    });
    const notMine = await insertDeal(other.user.id, 'OPEN');

    const ids = async (query: string) =>
      (await get(`/api/owner/deals?${query}`)).body.items.map((d: { id: string }) => d.id);
    expect(new Set(await ids(`creatorId=${creator.user.id}`))).toEqual(
      new Set([mine.id, barter.id]),
    );
    expect(await ids(`creatorId=${creator.user.id}&kind=PAID`)).toEqual([mine.id]);
    expect(await ids(`brandId=${other.user.id}`)).toEqual([notMine.id]);
    expect((await get('/api/owner/deals?creatorId=not-an-id')).status).toBe(400);
    expect((await get(`/api/owner/export/deals?brandId=${brand.user.id}`)).status).toBe(400);
  });
});
