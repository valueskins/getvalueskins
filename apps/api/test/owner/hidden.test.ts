import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { deals, ownerHiddenDeals } from '../../src/db/schema/index.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { NOW, brandWithBilling, http, insertDeal } from '../helpers/deals.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
const MINUTE = 60 * 1000;
let clock: Date;
let app: Express;
let owner: string;

beforeAll(resetDb);
beforeEach(async () => {
  await truncateAll();
  clock = NOW;
  app = createApp(env, { now: () => clock });
  owner = await ownerSessionCookie(env, NOW);
});
afterAll(closeDb);

const hide = (id: string, cookie: string | null = owner) =>
  http(app).send('post', `/api/owner/deals/${id}/hide`, cookie ?? undefined);
const unhide = (id: string, cookie: string | null = owner) =>
  http(app).send('post', `/api/owner/deals/${id}/unhide`, cookie ?? undefined);

describe('hiding and showing a deal', () => {
  it('refuses every route without an owner session, an admin user session included', async () => {
    const brand = await brandWithBilling();
    const deal = await insertDeal(brand.user.id, 'OPEN');
    const admin = await adminUser();
    for (const cookie of [null, admin.cookie, brand.cookie]) {
      expect((await hide(deal.id, cookie)).status).toBe(401);
      expect((await unhide(deal.id, cookie)).status).toBe(401);
    }
    expect(await db.select().from(ownerHiddenDeals)).toHaveLength(0);
  });

  it('hides a deal, keeps the first time on a second hide, and changes nothing on the deal', async () => {
    const brand = await brandWithBilling();
    const deal = await insertDeal(brand.user.id, 'COMPLETED', { commissionPaidAt: NOW });
    const [before] = await db.select().from(deals).where(eq(deals.id, deal.id));

    const res = await hide(deal.id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });

    clock = new Date(NOW.getTime() + 5 * MINUTE);
    expect((await hide(deal.id)).status).toBe(200);

    const rows = await db.select().from(ownerHiddenDeals);
    expect(rows).toEqual([{ dealId: deal.id, hiddenAt: NOW }]);
    const [after] = await db.select().from(deals).where(eq(deals.id, deal.id));
    expect(after).toEqual(before);
  });

  it('shows a deal again, and showing a deal that is not hidden is fine', async () => {
    const brand = await brandWithBilling();
    const deal = await insertDeal(brand.user.id, 'OPEN');
    await hide(deal.id);
    expect((await unhide(deal.id)).body).toEqual({ ok: true });
    expect(await db.select().from(ownerHiddenDeals)).toHaveLength(0);
    expect((await unhide(deal.id)).status).toBe(200);
  });

  it('answers 404 for an unknown or malformed id', async () => {
    for (const id of [randomUUID(), 'not-a-uuid']) {
      const hidden = await hide(id);
      expect(hidden.status).toBe(404);
      expect(hidden.body.error.code).toBe('NOT_FOUND');
      expect((await unhide(id)).status).toBe(404);
    }
    expect(await db.select().from(ownerHiddenDeals)).toHaveLength(0);
  });

  it('refuses the 61st hide or show in an hour with 429 and Retry-After', async () => {
    const brand = await brandWithBilling();
    const deal = await insertDeal(brand.user.id, 'OPEN');
    for (let n = 0; n < 30; n += 1) {
      expect((await hide(deal.id)).status).toBe(200);
      expect((await unhide(deal.id)).status).toBe(200);
    }
    const res = await hide(deal.id);
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });
});
