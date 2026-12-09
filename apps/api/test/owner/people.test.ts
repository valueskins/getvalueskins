import { OWNER_AGE_BANDS, OWNER_USERS_PAGE, currentAge, ownerBandOf } from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { brandBilling, directPayments, ownerHiddenDeals } from '../../src/db/schema/index.js';
import { adminUser } from '../admin/helpers.js';
import { createUserWithSession } from '../helpers/auth.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import {
  NOW,
  brandWithBilling,
  breakdownColumns,
  creatorWithPayout,
  http,
  insertApplication,
  insertDeal,
} from '../helpers/deals.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
let app: Express;
let owner: string;

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number, extraMs = 0) => new Date(NOW.getTime() - days * DAY - extraMs);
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

const summary = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/users/summary${query}`, cookie ?? undefined);
const creators = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/creators${query}`, cookie ?? undefined);
const brands = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/brands${query}`, cookie ?? undefined);
const eqUser = (id: string) => eq(brandBilling.userId, id);

/** A creator signed up on `createdAt`; everything else is a finished, verified profile. */
const creator = (createdAt: Date, overrides: Parameters<typeof creatorWithPayout>[1] = {}) =>
  creatorWithPayout('ACTIVE', { createdAt, ...overrides });

describe('the owner people routes refuse anyone without an owner session', () => {
  it('answers 401 with no session, an admin session and a brand session', async () => {
    const brand = await brandWithBilling();
    const admin = await adminUser();
    for (const cookie of [null, admin.cookie, brand.cookie]) {
      expect((await summary('', cookie)).status).toBe(401);
      expect((await creators('', cookie)).status).toBe(401);
      expect((await brands('', cookie)).status).toBe(401);
    }
  });

  it('refuses unknown fields, the page number and a bad cursor with 400', async () => {
    for (const path of [summary, creators, brands]) {
      expect((await path('?page=2')).status).toBe(400);
      expect((await path('?surprise=1')).status).toBe(400);
      expect((await path('?from=2026-10-01')).status).toBe(400);
    }
    expect((await creators('?cursor=not-a-cursor')).status).toBe(400);
    expect((await brands('?cursor=not-a-cursor')).status).toBe(400);
  });
});

describe('GET /api/owner/users/summary', () => {
  async function fixtures() {
    // Creators: every one of them signed up on a date set here, never by the database clock.
    await creator(ago(40), {
      city: 'Pune',
      gender: 'FEMALE',
      age: 25,
      ageRecordedAt: NOW,
      followersCount: 9_999,
      lastActiveAt: ago(7),
    });
    await creator(ago(30), {
      city: ' Pune ',
      gender: 'MALE',
      age: 24,
      ageRecordedAt: NOW,
      followersCount: 10_000,
      lastActiveAt: ago(7, 1),
    });
    await creator(ago(20), {
      city: 'Mumbai',
      gender: 'OTHER',
      age: 44,
      ageRecordedAt: NOW,
      followersCount: 50_000,
      lastActiveAt: ago(30),
    });
    await creator(ago(10), {
      city: 'Delhi',
      gender: 'PREFER_NOT_TO_SAY',
      age: 45,
      ageRecordedAt: NOW,
      followersCount: 500_000,
      lastActiveAt: ago(30, 1),
    });
    // Nothing given, nothing finished, no UPI ID: counted in "not given" and "not known".
    await createUserWithSession({
      role: 'CREATOR',
      createdAt: ago(5),
      city: null,
      gender: null,
      age: null,
      ageRecordedAt: null,
      followersCount: null,
    });
    // A deleted creator is only a count.
    await creator(ago(5), { deletedAt: ago(1), city: null });
    // No role: neither a creator nor a brand.
    await createUserWithSession({ createdAt: ago(5), email: 'norole@example.com' });

    await brandWithBilling({ createdAt: ago(40), lastActiveAt: ago(1) });
    const gst = await brandWithBilling({ createdAt: ago(20), lastActiveAt: ago(8) });
    await db
      .update(brandBilling)
      .set({ billingState: 'Maharashtra', gstin: '27ABCDE1234F1Z5' })
      .where(eqUser(gst.user.id));
    await createUserWithSession({ role: 'BRAND', createdAt: ago(3) });
    await brandWithBilling({ createdAt: ago(3), deletedAt: ago(1) });
  }

  it('counts creators, brands, bands and deleted accounts against fixture users', async () => {
    await fixtures();
    const res = await summary();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { creators: c, brands: b } = res.body;

    expect(c.total).toBe(5);
    expect(c.deleted).toBe(1);
    expect(c.onboarded).toBe(4);
    expect(c.emailVerified).toBe(4);
    expect(c.upiSaved).toBe(4);
    // Seven days ago to the millisecond counts; one millisecond older does not.
    expect(c.active7Days).toBe(1);
    expect(c.active30Days).toBe(3);

    expect(c.byCity).toEqual([
      { label: 'Pune', count: 2 },
      { label: 'Delhi', count: 1 },
      { label: 'Mumbai', count: 1 },
      { label: 'Not given', count: 1 },
    ]);
    expect(c.byGender).toEqual([
      { label: 'Male', count: 1 },
      { label: 'Female', count: 1 },
      { label: 'Other', count: 1 },
      { label: 'Prefer not to say', count: 1 },
      { label: 'Not given', count: 1 },
    ]);
    expect(c.byAge).toEqual([
      { label: '18 to 24', count: 1 },
      { label: '25 to 34', count: 1 },
      { label: '35 to 44', count: 1 },
      { label: '45 and over', count: 1 },
      { label: 'Not given', count: 1 },
    ]);
    expect(c.byFollowers.map((i: { count: number }) => i.count)).toEqual([1, 1, 1, 0, 1, 1]);
    expect(c.byFollowers.at(-1)).toEqual({ label: 'Not known', count: 1 });

    expect(b.total).toBe(3);
    expect(b.deleted).toBe(1);
    expect(b.billingAdded).toBe(2);
    expect(b.gstinAdded).toBe(1);
    expect(b.onboarded).toBe(2);
    expect(b.emailVerified).toBe(2);
    expect(b.active7Days).toBe(1);
    expect(b.active30Days).toBe(2);
    expect(b.byBillingState).toEqual([
      { label: 'Karnataka', count: 1 },
      { label: 'Maharashtra', count: 1 },
      { label: 'No billing yet', count: 1 },
    ]);
  });

  it('puts a follower count in the band that starts at its lower number', async () => {
    const counts = [0, 9_999, 10_000, 49_999, 50_000, 99_999, 100_000, 499_999, 500_000];
    for (const followersCount of counts) await creator(ago(1), { followersCount });
    const res = await summary();
    expect(res.body.creators.byFollowers).toEqual([
      { label: 'Under 10,000', count: 2 },
      { label: '10,000 to 49,999', count: 2 },
      { label: '50,000 to 99,999', count: 2 },
      { label: '100,000 to 499,999', count: 2 },
      { label: '500,000 and over', count: 1 },
      { label: 'Not known', count: 0 },
    ]);
  });

  it('works the age out like currentAge does, on both sides of each birthday', async () => {
    const given: Array<[number, Date]> = [
      [24, NOW],
      [24, ist('2025-10-09T10:00:00')],
      [24, new Date(NOW.getTime() - 365 * DAY)],
      [24, new Date(NOW.getTime() - 366 * DAY)],
      [34, new Date('2025-10-09T04:30:00Z')],
      [34, new Date('2025-10-09T04:30:01Z')],
      [43, new Date('2025-10-09T04:30:00Z')],
      [44, new Date('2025-10-09T04:30:01Z')],
      [44, new Date('2024-10-09T04:30:00Z')],
      [18, new Date('2020-02-01T00:00:00Z')],
    ];
    for (const [age, ageRecordedAt] of given) await creator(ago(1), { age, ageRecordedAt });
    const expected = new Map<string, number>();
    for (const [age, recordedAt] of given) {
      const band = ownerBandOf(OWNER_AGE_BANDS, currentAge(age, recordedAt, NOW));
      const label = band?.label ?? 'Not given';
      expected.set(label, (expected.get(label) ?? 0) + 1);
    }
    const res = await summary();
    for (const item of res.body.creators.byAge as { label: string; count: number }[]) {
      expect(item.count, item.label).toBe(expected.get(item.label) ?? 0);
    }
  });

  it('counts sign-ups by India Standard Time month and filters by the range', async () => {
    await creator(ist('2026-08-15T12:00:00'));
    await creator(new Date('2026-09-30T18:29:59Z'));
    await creator(new Date('2026-09-30T18:30:00Z'));
    await creator(ist('2026-10-09T09:00:00'));
    await creator(ist('2026-10-05T09:00:00'), { deletedAt: ago(1) });
    await brandWithBilling({ createdAt: ist('2026-10-02T09:00:00') });

    const all = await summary();
    expect(all.body.months).toEqual([
      { month: '2026-08', creators: 1, brands: 0 },
      { month: '2026-09', creators: 1, brands: 0 },
      { month: '2026-10', creators: 2, brands: 1 },
    ]);
    expect(all.body.creators.total).toBe(4);

    // The range covers whole India Standard Time days.
    const october = await summary('?from=2026-10-01&to=2026-10-31');
    expect(october.body.range).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(october.body.creators.total).toBe(2);
    expect(october.body.brands.total).toBe(1);
    expect(october.body.creators.deleted).toBe(1);
    expect(october.body.months).toEqual([{ month: '2026-10', creators: 2, brands: 1 }]);

    const september = await summary('?from=2026-09-01&to=2026-09-30');
    expect(september.body.creators.total).toBe(1);
    expect(september.body.months).toEqual([{ month: '2026-09', creators: 1, brands: 0 }]);
  });

  it('answers zeros and no months when nobody has signed up', async () => {
    const res = await summary();
    expect(res.status).toBe(200);
    expect(res.body.creators.total).toBe(0);
    expect(res.body.brands.total).toBe(0);
    expect(res.body.months).toEqual([]);
    expect(res.body.creators.byCity).toEqual([]);
  });

  it('groups spellings of a city that differ in case and spaces, shown as the most common one', async () => {
    for (const city of ['goa', ' Goa', 'Goa ', 'GOA']) await creator(ago(1), { city });
    const res = await summary();
    expect(res.body.creators.byCity).toEqual([{ label: 'Goa', count: 4 }]);
  });

  it('groups the cities after the 15th as other cities', async () => {
    for (let i = 1; i <= 17; i += 1) {
      for (let n = 0; n < 18 - i; n += 1) await creator(ago(1), { city: `City ${i}` });
    }
    const res = await summary();
    const byCity = res.body.creators.byCity as { label: string; count: number }[];
    expect(byCity).toHaveLength(16);
    expect(byCity[0]).toEqual({ label: 'City 1', count: 17 });
    expect(byCity.at(-1)).toEqual({ label: 'Other cities', count: 2 + 1 });
  });
});

describe('GET /api/owner/creators', () => {
  async function dealsFor() {
    const brand = await brandWithBilling();
    const money = breakdownColumns();
    const earner = await creator(ago(10), {
      username: 'earner',
      name: 'Earner Name',
      city: 'Pune',
      age: 30,
      ageRecordedAt: NOW,
      followersCount: 12_345,
    });
    const idle = await creator(ago(9), { username: 'idle', name: 'No Deals', city: 'Delhi' });
    await createUserWithSession({
      role: 'CREATOR',
      username: 'unfinished',
      name: 'Not Finished',
      email: null,
      createdAt: ago(8),
      city: null,
      payoutVpa: null,
      onboardingCompletedAt: null,
      emailVerifiedAt: null,
    });

    const completed = await insertDeal(brand.user.id, 'COMPLETED', {
      creatorId: earner.user.id,
      commissionPaidAt: NOW,
    });
    const advancePaid = await insertDeal(brand.user.id, 'ADVANCE_PAID', {
      creatorId: earner.user.id,
      commissionPaidAt: NOW,
    });
    const cancelled = await insertDeal(brand.user.id, 'CANCELLED', {
      creatorId: earner.user.id,
      commissionPaidAt: NOW,
      cancelledAt: NOW,
    });
    const hidden = await insertDeal(brand.user.id, 'COMPLETED', {
      creatorId: earner.user.id,
      commissionPaidAt: NOW,
    });
    const open = await insertDeal(brand.user.id, 'OPEN');
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });

    for (const deal of [completed, advancePaid, cancelled, hidden]) {
      await insertApplication(deal.id, earner.user.id, 'CONFIRMED');
    }
    await insertApplication(open.id, earner.user.id, 'APPLIED');

    // A confirmed advance lowers what is owed; a disputed final does not.
    const payment = {
      dealId: advancePaid.id,
      reference: 'REF1',
      paidToVpa: earner.user.payoutVpa!,
      recordedBy: brand.user.id,
      recordedAt: NOW,
    };
    await db.insert(directPayments).values([
      {
        ...payment,
        stage: 'ADVANCE',
        amountPaise: money.advancePaise,
        confirmedBy: earner.user.id,
        confirmedAt: NOW,
      },
      {
        ...payment,
        stage: 'FINAL',
        reference: 'REF2',
        amountPaise: money.finalPaise,
        disputedAt: NOW,
        disputeReason: 'Nothing arrived',
      },
    ]);
    return { earner, idle, money };
  }

  it('lists every column, newest first, with earned and owed leaving out hidden deals', async () => {
    const { earner, money } = await dealsFor();
    const res = await creators();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.total).toBe(3);
    expect(res.body.nextCursor).toBeNull();
    expect(res.body.items.map((i: { username: string }) => i.username)).toEqual([
      'unfinished',
      'idle',
      'earner',
    ]);

    const row = res.body.items[2];
    expect(row).toMatchObject({
      id: earner.user.id,
      username: 'earner',
      name: 'Earner Name',
      email: earner.user.email,
      emailVerified: true,
      city: 'Pune',
      age: 30,
      gender: 'FEMALE',
      followers: 12_345,
      accountType: 'MEDIA_CREATOR',
      onboarded: true,
      upiSaved: true,
      // Applications on the hidden deal are left out: 3 of the 4 deals and the open one.
      applicationsSent: 4,
      dealsConfirmed: 3,
      dealsCompleted: 1,
      totalEarnedPaise: money.creatorAmountPaise,
      amountOwedPaise: money.creatorAmountPaise - money.advancePaise,
    });
    expect(row.joinedAt).toBe(ago(10).toISOString());

    const idle = res.body.items[1];
    expect(idle).toMatchObject({
      applicationsSent: 0,
      dealsConfirmed: 0,
      dealsCompleted: 0,
      totalEarnedPaise: 0,
      amountOwedPaise: 0,
    });
    const unfinished = res.body.items[0];
    expect(unfinished).toMatchObject({
      onboarded: false,
      emailVerified: false,
      upiSaved: false,
      email: null,
      city: null,
      lastActiveAt: null,
    });
  });

  it('never owes less than zero, and leaves a hidden deal out of what is owed', async () => {
    const brand = await brandWithBilling();
    const money = breakdownColumns();
    const person = await creator(ago(3), { username: 'overpaid' });
    const payment = (dealId: string, stage: 'ADVANCE' | 'FINAL', amountPaise: number) => ({
      dealId,
      stage,
      amountPaise,
      reference: `REF-${stage}-${amountPaise}`,
      paidToVpa: person.user.payoutVpa!,
      recordedBy: brand.user.id,
      recordedAt: NOW,
      confirmedBy: person.user.id,
      confirmedAt: NOW,
    });
    // Confirmed payments add up to more than the share: owed is zero, not negative.
    const overpaid = await insertDeal(brand.user.id, 'ADVANCE_PAID', {
      creatorId: person.user.id,
      commissionPaidAt: NOW,
    });
    await db
      .insert(directPayments)
      .values([
        payment(overpaid.id, 'ADVANCE', money.creatorAmountPaise),
        payment(overpaid.id, 'FINAL', 1),
      ]);
    // A deal that is still owed, then the same kind of deal hidden: only the first counts.
    await insertDeal(brand.user.id, 'APPROVED', {
      creatorId: person.user.id,
      commissionPaidAt: NOW,
    });
    const hidden = await insertDeal(brand.user.id, 'ADVANCE_PAID', {
      creatorId: person.user.id,
      commissionPaidAt: NOW,
    });
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });

    const res = await creators('?q=overpaid');
    expect(res.body.items[0]).toMatchObject({
      dealsConfirmed: 2,
      amountOwedPaise: money.creatorAmountPaise,
    });
  });

  it('searches by username or name, and filters by city and onboarding', async () => {
    await dealsFor();
    const names = (res: { body: { items: { username: string }[] } }) =>
      res.body.items.map((i) => i.username);

    expect(names(await creators('?q=EARN'))).toEqual(['earner']);
    expect(names(await creators('?q=%40idle'))).toEqual(['idle']);
    expect(names(await creators('?q=No%20Deals'))).toEqual(['idle']);
    expect(names(await creators('?q=%25'))).toEqual([]);
    expect(names(await creators('?city=pune'))).toEqual(['earner']);
    expect(names(await creators('?city=%20DELHI%20'))).toEqual(['idle']);
    expect(names(await creators('?onboarded=false'))).toEqual(['unfinished']);
    expect(names(await creators('?onboarded=true'))).toEqual(['idle', 'earner']);
    const filtered = await creators('?onboarded=true&q=idle');
    expect(filtered.body.total).toBe(1);
  });

  it('filters by sign-up date at India Standard Time midnight', async () => {
    await creator(new Date('2026-09-30T18:29:59Z'), { username: 'before' });
    await creator(new Date('2026-09-30T18:30:00Z'), { username: 'first' });
    await creator(new Date('2026-10-31T18:29:59Z'), { username: 'last' });
    await creator(new Date('2026-10-31T18:30:00Z'), { username: 'after' });
    const res = await creators('?from=2026-10-01&to=2026-10-31');
    expect(res.body.items.map((i: { username: string }) => i.username).sort()).toEqual([
      'first',
      'last',
    ]);
  });

  it('pages 27 creators as 25 and 2, never lists a deleted one, and refuses a bad cursor', async () => {
    for (let i = 1; i <= 27; i += 1) await creator(ago(1), { username: `page${i}` });
    await creator(ago(1), { username: 'gone', deletedAt: ago(1) });
    const first = await creators();
    expect(first.body.total).toBe(27);
    expect(first.body.items).toHaveLength(OWNER_USERS_PAGE);
    expect(first.body.items[0].username).toBe('page27');
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const second = await creators(`?cursor=${encodeURIComponent(first.body.nextCursor)}`);
    expect(second.body.items.map((i: { username: string }) => i.username)).toEqual([
      'page2',
      'page1',
    ]);
    expect(second.body.nextCursor).toBeNull();
    const all = [...first.body.items, ...second.body.items].map(
      (i: { username: string }) => i.username,
    );
    expect(all).not.toContain('gone');
    expect(new Set(all).size).toBe(27);
  });

  it('answers an empty list when there are no creators', async () => {
    const res = await creators();
    expect(res.body).toEqual({ kind: 'ALL', items: [], nextCursor: null, total: 0 });
  });
});

describe('GET /api/owner/brands', () => {
  async function dealsFor() {
    const brand = await brandWithBilling({ username: 'spender', name: 'Spender Brand' });
    await db
      .update(brandBilling)
      .set({ billingName: 'Spender Pvt Ltd', billingState: 'Goa', gstin: '30ABCDE1234F1Z5' })
      .where(eqUser(brand.user.id));
    const none = await createUserWithSession({
      role: 'BRAND',
      username: 'newbrand',
      name: 'New Brand',
      email: null,
      createdAt: ago(2),
      onboardingCompletedAt: null,
      emailVerifiedAt: null,
      website: null,
    });
    const money = breakdownColumns();
    const completed = await insertDeal(brand.user.id, 'COMPLETED', { commissionPaidAt: NOW });
    await insertDeal(brand.user.id, 'ADVANCE_PAID', { commissionPaidAt: NOW });
    await insertDeal(brand.user.id, 'CANCELLED', { commissionPaidAt: NOW, cancelledAt: NOW });
    await insertDeal(brand.user.id, 'OPEN');
    await insertDeal(brand.user.id, 'DRAFT');
    const hidden = await insertDeal(brand.user.id, 'COMPLETED', { commissionPaidAt: NOW });
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
    return { brand, none, money, completed };
  }

  it('lists every column, with spend and fees leaving out hidden deals', async () => {
    const { brand, money } = await dealsFor();
    const res = await brands();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.total).toBe(2);
    expect(res.body.items.map((i: { username: string }) => i.username)).toEqual([
      'newbrand',
      'spender',
    ]);
    expect(res.body.items[1]).toMatchObject({
      id: brand.user.id,
      username: 'spender',
      name: 'Spender Brand',
      email: brand.user.email,
      emailVerified: true,
      billingName: 'Spender Pvt Ltd',
      billingState: 'Goa',
      gstin: '30ABCDE1234F1Z5',
      website: 'https://brand.example',
      onboarded: true,
      // Three fee-paid deals, one open, one draft that was never published; the hidden one is out.
      dealsPosted: 4,
      dealsFeePaid: 3,
      dealsCompleted: 1,
      dealsCancelled: 1,
      // The budget already holds the fee, so spend is the budgets alone.
      totalSpendPaise: 3 * money.budgetPaise,
      feesPaidPaise: 3 * money.commissionTotalPaise,
    });
    expect(res.body.items[0]).toMatchObject({
      billingName: null,
      billingState: null,
      gstin: null,
      website: null,
      email: null,
      onboarded: false,
      emailVerified: false,
      dealsPosted: 0,
      dealsFeePaid: 0,
      dealsCompleted: 0,
      dealsCancelled: 0,
      totalSpendPaise: 0,
      feesPaidPaise: 0,
    });
  });

  it('searches by username, name or billing name and never lists a deleted brand', async () => {
    await dealsFor();
    await brandWithBilling({ username: 'removed', deletedAt: ago(1) });
    const names = (res: { body: { items: { username: string }[] } }) =>
      res.body.items.map((i) => i.username);
    expect(names(await brands('?q=spender'))).toEqual(['spender']);
    expect(names(await brands('?q=Spender%20Brand'))).toEqual(['spender']);
    expect(names(await brands('?q=pvt'))).toEqual(['spender']);
    expect(names(await brands('?q=%40newbrand'))).toEqual(['newbrand']);
    expect(names(await brands('?q=removed'))).toEqual([]);
    expect((await brands()).body.total).toBe(2);
  });

  it('pages 27 brands as 25 and 2, and filters by sign-up date', async () => {
    for (let i = 1; i <= 27; i += 1) {
      await createUserWithSession({ role: 'BRAND', username: `b${i}`, createdAt: ago(1) });
    }
    const first = await brands();
    expect(first.body.items).toHaveLength(OWNER_USERS_PAGE);
    expect(first.body.total).toBe(27);
    const second = await brands(`?cursor=${encodeURIComponent(first.body.nextCursor)}`);
    expect(second.body.items).toHaveLength(2);
    expect(second.body.nextCursor).toBeNull();

    const none = await brands('?from=2026-01-01&to=2026-01-31');
    expect(none.body).toEqual({ kind: 'ALL', items: [], nextCursor: null, total: 0 });
  });
});

describe('privacy', () => {
  it('never returns a UPI ID, or a key for one, from any of the three routes', async () => {
    const brand = await brandWithBilling();
    const saved = await creator(ago(2), { payoutName: 'Private Name' });
    const deal = await insertDeal(brand.user.id, 'ADVANCE_PAID', {
      creatorId: saved.user.id,
      commissionPaidAt: NOW,
    });
    await insertApplication(deal.id, saved.user.id, 'CONFIRMED');
    const vpa = saved.user.payoutVpa!;
    expect(vpa).toContain('@');

    for (const res of [await summary(), await creators(), await brands()]) {
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(vpa);
      expect(text).not.toContain(vpa.split('@')[0]!);
      expect(text).not.toContain('@okaxis');
      expect(text).not.toContain('Private Name');
      expect(text.toLowerCase()).not.toContain('payoutvpa');
      expect(text.toLowerCase()).not.toContain('pan');
    }
    expect((await creators()).body.items[0].upiSaved).toBe(true);
  });
});
