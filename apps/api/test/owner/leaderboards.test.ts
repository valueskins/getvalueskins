import { computeBreakdown } from '@valueskins/shared';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { ownerHiddenDeals } from '../../src/db/schema/index.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { createUserWithSession } from '../helpers/auth.js';
import { NOW, brandWithBilling, creatorWithPayout, http, insertDeal } from '../helpers/deals.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
let app: Express;
let owner: string;

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const rupees = (n: number) => computeBreakdown(n * 100, 0);

beforeAll(async () => {
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  app = createApp(env, { now: () => NOW });
  owner = await ownerSessionCookie(env, NOW);
});
afterAll(closeDb);

const boards = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/leaderboards${query}`, cookie ?? undefined);

const brandNamed = (username: string) => brandWithBilling({ username });
const creatorNamed = (username: string, city: string | null, extra = {}) =>
  creatorWithPayout('ACTIVE', { username, city, ...extra });

/** A deal whose fee is paid `paidDaysAgo` days ago, for `budgetRupees`, with the given breakdown. */
function paidDeal(
  brandId: string,
  status: Parameters<typeof insertDeal>[1],
  budgetRupees: number,
  extra: Partial<Parameters<typeof insertDeal>[2]> = {},
) {
  return insertDeal(brandId, status, {
    ...rupees(budgetRupees),
    commissionPaidAt: ago(5),
    ...extra,
  });
}

describe('GET /api/owner/leaderboards', () => {
  async function fixtures() {
    const [alpha, bravo, charlie, delta, echo, foxtrot] = [
      await brandNamed('alpha'),
      await brandNamed('bravo'),
      await brandNamed('charlie'),
      await brandNamed('delta'),
      await brandNamed('echo'),
      await brandNamed('foxtrot'),
    ];
    const one = await creatorNamed('cr_one', 'Pune');
    const two = await creatorNamed('cr_two', ' pune ');
    const three = await creatorNamed('cr_three', 'Delhi');
    const four = await creatorNamed('cr_four', 'Mumbai');
    const gone = await createUserWithSession({
      role: 'CREATOR',
      username: 'gone',
      city: 'Chennai',
      deletedAt: new Date(),
    });

    // alpha: three small deals. bravo: one big deal. charlie and delta: one small deal each.
    await paidDeal(alpha.user.id, 'COMPLETED', 10_000, { creatorId: one.user.id });
    await paidDeal(alpha.user.id, 'COMPLETED', 10_000, { creatorId: one.user.id });
    await paidDeal(alpha.user.id, 'COMPLETED', 10_000, { creatorId: three.user.id });
    await paidDeal(bravo.user.id, 'COMPLETED', 50_000, { creatorId: two.user.id });
    await paidDeal(charlie.user.id, 'APPROVED', 10_000, { creatorId: four.user.id });
    await paidDeal(delta.user.id, 'COMPLETED', 10_000, { creatorId: gone.user.id });

    // Left out: a hidden deal, a deal whose fee is not paid, a draft with no fee.
    const hidden = await paidDeal(echo.user.id, 'COMPLETED', 90_000, { creatorId: one.user.id });
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: ago(1) });
    await insertDeal(foxtrot.user.id, 'CONFIRMED', { ...rupees(70_000), creatorId: four.user.id });
    return { alpha, bravo, charlie, delta, one, two, three, four, gone };
  }

  it('ranks brands by budget and by number of fee-paid deals, with ties sharing a rank', async () => {
    await fixtures();
    const { body } = await boards();
    expect(body.brandsBySpend).toEqual([
      { rank: 1, id: expect.any(String), username: 'bravo', amountPaise: 50_000_00 },
      { rank: 2, id: expect.any(String), username: 'alpha', amountPaise: 30_000_00 },
      { rank: 3, id: expect.any(String), username: 'charlie', amountPaise: 10_000_00 },
      { rank: 3, id: expect.any(String), username: 'delta', amountPaise: 10_000_00 },
    ]);
    // Equal counts are ordered by username.
    expect(
      body.brandsByDeals.map((r: { rank: number; username: string; count: number }) => [
        r.rank,
        r.username,
        r.count,
      ]),
    ).toEqual([
      [1, 'alpha', 3],
      [2, 'bravo', 1],
      [2, 'charlie', 1],
      [2, 'delta', 1],
    ]);
  });

  it('counts the budget only, not the fee on top of it', async () => {
    const { bravo } = await fixtures();
    const row = (await boards()).body.brandsBySpend.find(
      (r: { id: string }) => r.id === bravo.user.id,
    );
    expect(row.amountPaise).toBe(rupees(50_000).budgetPaise);
  });

  it('ranks creators by earnings and by completed deals, completed deals only', async () => {
    await fixtures();
    const { body } = await boards();
    type Row = { rank: number; username: string | null; amountPaise?: number; count?: number };
    expect(body.creatorsByEarnings.map((r: Row) => [r.rank, r.username, r.amountPaise])).toEqual([
      [1, 'cr_two', rupees(50_000).creatorAmountPaise],
      [2, 'cr_one', 2 * rupees(10_000).creatorAmountPaise],
      [3, 'cr_three', rupees(10_000).creatorAmountPaise],
      // A deleted creator is kept in the ranking but has no name and no link.
      [3, null, rupees(10_000).creatorAmountPaise],
    ]);
    expect(body.creatorsByCompletedDeals.map((r: Row) => [r.rank, r.username, r.count])).toEqual([
      [1, 'cr_one', 2],
      [2, 'cr_three', 1],
      [2, 'cr_two', 1],
      [2, null, 1],
    ]);
  });

  it('groups creator cities by completed deals, ignoring case and spaces, and skips deleted creators', async () => {
    await fixtures();
    const { body } = await boards();
    expect(body.citiesByCompletedDeals).toEqual([
      { rank: 1, city: expect.stringMatching(/^pune$/i), count: 3 },
      { rank: 2, city: 'Delhi', count: 1 },
    ]);
  });

  it('leaves out hidden deals, unpaid fees and deals that are not completed for creators', async () => {
    await fixtures();
    const text = JSON.stringify((await boards()).body);
    expect(text).not.toContain('echo');
    expect(text).not.toContain('foxtrot');
    expect(text).not.toContain('cr_four');
    expect(text).not.toContain('Chennai');
  });

  it('orders totals as numbers, not as text', async () => {
    const small = await brandNamed('small');
    const big = await brandNamed('big');
    await paidDeal(small.user.id, 'OPEN', 9_000);
    await paidDeal(big.user.id, 'OPEN', 10_000);
    const { body } = await boards();
    expect(body.brandsBySpend.map((r: { username: string }) => r.username)).toEqual([
      'big',
      'small',
    ]);
  });

  it('shows only the top ten of each list', async () => {
    for (let i = 1; i <= 12; i += 1) {
      const brand = await brandNamed(`brand${String(i).padStart(2, '0')}`);
      await paidDeal(brand.user.id, 'OPEN', 10_000 + i * 1_000);
    }
    const { body } = await boards();
    expect(body.brandsBySpend).toHaveLength(10);
    expect(body.brandsBySpend[0].username).toBe('brand12');
    expect(body.brandsByDeals).toHaveLength(10);
  });

  it('filters by the date the fee was paid, in India Standard Time', async () => {
    const brand = await brandNamed('edge');
    const other = await brandNamed('edge_two');
    await paidDeal(brand.user.id, 'OPEN', 10_000, {
      commissionPaidAt: new Date('2026-09-30T18:29:59Z'),
    });
    await paidDeal(other.user.id, 'OPEN', 10_000, {
      commissionPaidAt: new Date('2026-09-30T18:30:00Z'),
    });
    await paidDeal(other.user.id, 'OPEN', 10_000, {
      commissionPaidAt: new Date('2026-10-01T18:30:00Z'),
    });
    const res = await boards('?from=2026-10-01&to=2026-10-01');
    expect(res.body.range).toEqual({ from: '2026-10-01', to: '2026-10-01' });
    expect(res.body.brandsBySpend).toHaveLength(1);
    expect(res.body.brandsBySpend[0]).toMatchObject({
      username: 'edge_two',
      amountPaise: 10_000_00,
    });
  });

  it('answers with empty lists when nothing was paid', async () => {
    const res = await boards();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      brandsBySpend: [],
      brandsByDeals: [],
      creatorsByEarnings: [],
      creatorsByCompletedDeals: [],
      citiesByCompletedDeals: [],
    });
  });

  it('never returns a UPI ID, an email address or a token', async () => {
    await fixtures();
    const text = JSON.stringify((await boards()).body).toLowerCase();
    expect(text).not.toContain('@okaxis');
    expect(text).not.toContain('vpa');
    expect(text).not.toContain('email');
    expect(text).not.toContain('token');
  });

  it('refuses anyone without an owner session, and a bad query', async () => {
    const brand = await brandWithBilling();
    const admin = await adminUser();
    for (const cookie of [null, admin.cookie, brand.cookie]) {
      expect((await boards('', cookie)).status).toBe(401);
    }
    expect((await boards('?to=2026-10-01')).status).toBe(400);
    expect((await boards('?surprise=1')).status).toBe(400);
  });
});
