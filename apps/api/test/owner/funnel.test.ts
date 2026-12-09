import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { applications, dealEvents, ownerHiddenDeals } from '../../src/db/schema/index.js';
import {
  classifyFunnelDeal,
  summarizeFunnel,
  type FunnelDealInput,
} from '../../src/owner/funnel.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { NOW, brandWithBilling, creatorWithPayout, http, insertDeal } from '../helpers/deals.js';
import { ownerSessionCookie } from '../helpers/owner.js';
import { buildTestEnv } from '../testEnv.js';

const env = buildTestEnv({ OWNER_EMAIL: 'owner@example.test' });
let app: Express;
let owner: string;

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);

beforeAll(async () => {
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  app = createApp(env, { now: () => NOW });
  owner = await ownerSessionCookie(env, NOW);
});
afterAll(closeDb);

const funnel = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/funnel${query}`, cookie ?? undefined);

type Stage = { key: string; count: number; conversionPercent: number | null };
const counts = (res: { body: { stages: Stage[] } }) =>
  Object.fromEntries(res.body.stages.map((s) => [s.key, s.count]));

const event = (
  dealId: string,
  fromStatus: (typeof dealEvents.$inferInsert)['fromStatus'],
  toStatus: (typeof dealEvents.$inferInsert)['toStatus'],
  createdAt: Date,
) => ({ dealId, fromStatus, toStatus, actorType: 'USER' as const, createdAt });

const input = (overrides: Partial<FunnelDealInput> = {}): FunnelDealInput => ({
  status: 'OPEN',
  createdAt: ago(10),
  revisionCount: 0,
  applicationCount: 0,
  firstApplicationAt: null,
  publishedAt: null,
  confirmedAt: null,
  commissionPaidAt: null,
  advancePaidAt: null,
  contentUploadedAt: null,
  approvedAt: null,
  completedAt: null,
  eventAt: {},
  cancelledEvent: false,
  cancelledFrom: null,
  ...overrides,
});

describe('the time between stages in hours (pure)', () => {
  const HOUR = 60 * 60 * 1000;
  /** A deal drafted at `createdAt` and published `hours` later. */
  const published = (hours: number) =>
    input({
      status: 'OPEN',
      createdAt: ago(10),
      eventAt: { OPEN: new Date(ago(10).getTime() + hours * HOUR) },
    });
  const pair = (deals: FunnelDealInput[], from = 'DRAFTED', to = 'PUBLISHED') =>
    summarizeFunnel(deals, null).averages.daysBetweenStages.find(
      (p) => p.from === from && p.to === to,
    )!;

  it('gives the average and the median in hours, to one decimal', () => {
    // 2, 4 and 12 hours: the average is 6, the middle one is 4.
    expect(pair([published(2), published(4), published(12)])).toMatchObject({
      averageHours: 6,
      medianHours: 4,
      deals: 3,
    });
    // An even number: the median is the mean of the two in the middle.
    expect(pair([published(2), published(4), published(6), published(12)])).toMatchObject({
      averageHours: 6,
      medianHours: 5,
    });
    expect(pair([published(1.25)])).toMatchObject({ averageHours: 1.3, medianHours: 1.3 });
  });

  it('keeps the whole days it had', () => {
    expect(pair([published(36)])).toMatchObject({ days: 1.5, averageHours: 36, medianHours: 36 });
  });

  it('is null for a pair no deal went through, and never negative', () => {
    expect(pair([])).toMatchObject({ averageHours: null, medianHours: null, deals: 0 });
    expect(pair([published(-5)])).toMatchObject({ averageHours: 0, medianHours: 0 });
  });
});

describe('classifyFunnelDeal and summarizeFunnel (pure)', () => {
  it('keeps every stage a deal reached when it goes back for a revision', () => {
    const result = classifyFunnelDeal(
      input({
        status: 'REVISION_REQUESTED',
        eventAt: {
          OPEN: ago(9),
          CONFIRMED: ago(8),
          COMMISSION_PAID: ago(7),
          ADVANCE_PAID: ago(6),
          CONTENT_UPLOADED: ago(5),
        },
      }),
      'PAID',
    );
    expect(result.reached.CONTENT_UPLOADED).toBe(true);
    expect(result.reached.ADVANCE_CONFIRMED).toBe(true);
    expect(result.reached.APPROVED).toBe(false);
    expect(result.cancelled).toBe(false);
  });

  it('counts a deal in its current status even with no history and no date', () => {
    const result = classifyFunnelDeal(input({ status: 'APPROVED' }));
    expect(result.reached.APPROVED).toBe(true);
    expect(result.reached.APPLIED).toBe(true);
    expect(result.reached.COMPLETED).toBe(false);
  });

  it('counts a cancelled deal at the stage it was cancelled from, and keeps it out of the chain end', () => {
    const result = classifyFunnelDeal(
      input({ status: 'CANCELLED', cancelledEvent: true, cancelledFrom: 'APPROVED' }),
    );
    expect(result.cancelled).toBe(true);
    expect(result.cancelledFrom).toBe('APPROVED');
    expect(result.reached.APPROVED).toBe(true);
    expect(result.reached.COMPLETED).toBe(false);
  });

  it('puts a cancelled deal with no cancel row under Unknown', () => {
    const result = classifyFunnelDeal(input({ status: 'CANCELLED' }));
    expect(result.cancelledFrom).toBe('UNKNOWN');
  });

  it('gives no conversion for an empty first stage and clamps a backwards time to zero days', () => {
    const empty = summarizeFunnel([], null);
    expect(empty.stages.every((s) => s.count === 0 && s.conversionPercent === null)).toBe(true);
    expect(empty.averages.applicationsPerPublishedDeal).toBeNull();
    expect(empty.averages.daysBetweenStages.every((p) => p.days === null)).toBe(true);

    const backwards = summarizeFunnel(
      [input({ createdAt: ago(1), eventAt: { OPEN: ago(3) } })],
      null,
    );
    expect(backwards.averages.daysBetweenStages[0]).toMatchObject({ days: 0, deals: 1 });
  });
});

describe('GET /api/owner/funnel', () => {
  async function fixtures() {
    const brand = await brandWithBilling();
    const [c1, c2, c3] = [
      await creatorWithPayout(),
      await creatorWithPayout(),
      await creatorWithPayout(),
    ];
    const application = (
      dealId: string,
      creatorId: string,
      createdAt: Date,
      status: 'APPLIED' | 'CONFIRMED' | 'REJECTED' = 'APPLIED',
    ) => db.insert(applications).values({ dealId, creatorId, status, createdAt });

    // A: the whole path, with a revision in the middle. The first time into each status counts.
    const a = await insertDeal(brand.user.id, 'COMPLETED', {
      creatorId: c1.user.id,
      createdAt: ago(30),
      publishedAt: ago(29),
      revisionCount: 1,
    });
    await db
      .insert(dealEvents)
      .values([
        event(a.id, 'DRAFT', 'OPEN', ago(29)),
        event(a.id, 'OPEN', 'CONFIRMED', ago(25)),
        event(a.id, 'CONFIRMED', 'COMMISSION_PAID', ago(24)),
        event(a.id, 'COMMISSION_PAID', 'ADVANCE_PAID', ago(22)),
        event(a.id, 'ADVANCE_PAID', 'CONTENT_UPLOADED', ago(20)),
        event(a.id, 'CONTENT_UPLOADED', 'REVISION_REQUESTED', ago(19)),
        event(a.id, 'REVISION_REQUESTED', 'CONTENT_UPLOADED', ago(18)),
        event(a.id, 'CONTENT_UPLOADED', 'APPROVED', ago(16)),
        event(a.id, 'APPROVED', 'COMPLETED', ago(14)),
      ]);
    await application(a.id, c1.user.id, ago(27), 'CONFIRMED');
    await application(a.id, c2.user.id, ago(26), 'REJECTED');

    // B: cancelled from CONFIRMED.
    const b = await insertDeal(brand.user.id, 'CANCELLED', {
      creatorId: c2.user.id,
      createdAt: ago(20),
      publishedAt: ago(19),
    });
    await db
      .insert(dealEvents)
      .values([
        event(b.id, 'DRAFT', 'OPEN', ago(19)),
        event(b.id, 'OPEN', 'CONFIRMED', ago(16)),
        event(b.id, 'CONFIRMED', 'CANCELLED', ago(15)),
      ]);
    await application(b.id, c2.user.id, ago(18), 'CONFIRMED');

    // C: cancelled with no history at all.
    await insertDeal(brand.user.id, 'CANCELLED', { createdAt: ago(15), publishedAt: ago(14) });

    // D: a draft that was kept. E: open, no applications.
    await insertDeal(brand.user.id, 'DRAFT', { createdAt: ago(5) });
    await insertDeal(brand.user.id, 'OPEN', { createdAt: ago(4), publishedAt: ago(3) });

    // F: finished, with its own dates and no history (the backup rule).
    await insertDeal(brand.user.id, 'COMPLETED', {
      creatorId: c3.user.id,
      createdAt: ago(10),
      publishedAt: ago(9),
      confirmedAt: ago(8),
      commissionPaidAt: ago(7),
      advancePaidAt: ago(6),
      contentUploadedAt: ago(5),
      approvedAt: ago(4),
      completedAt: ago(3),
    });

    // H: open, with a payment note on the advance. It changes no status, so it reaches no stage.
    const h = await insertDeal(brand.user.id, 'OPEN', { createdAt: ago(3), publishedAt: ago(2) });
    await db.insert(dealEvents).values(event(h.id, 'ADVANCE_PAID', 'ADVANCE_PAID', ago(1)));

    // G: finished and hidden, so it is in no number.
    const g = await insertDeal(brand.user.id, 'COMPLETED', {
      creatorId: c3.user.id,
      createdAt: ago(40),
      publishedAt: ago(39),
    });
    await db
      .insert(dealEvents)
      .values([
        event(g.id, 'DRAFT', 'OPEN', ago(39)),
        event(g.id, 'APPROVED', 'COMPLETED', ago(30)),
      ]);
    await db.insert(ownerHiddenDeals).values({ dealId: g.id, hiddenAt: ago(1) });
    return { brand };
  }

  it('counts each deal at every stage it reached, with conversion between neighbours', async () => {
    await fixtures();
    const res = await funnel('?kind=PAID');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(counts(res)).toEqual({
      DRAFTED: 7,
      PUBLISHED: 6,
      APPLIED: 3,
      CONFIRMED: 3,
      FEE_PAID: 2,
      ADVANCE_CONFIRMED: 2,
      CONTENT_UPLOADED: 2,
      APPROVED: 2,
      COMPLETED: 2,
    });
    expect(res.body.stages.map((s: Stage) => s.conversionPercent)).toEqual([
      null,
      86,
      50,
      100,
      67,
      100,
      100,
      100,
      100,
    ]);
  });

  it('splits cancelled deals by the stage they were cancelled from', async () => {
    await fixtures();
    const res = await funnel();
    expect(res.body.cancelled).toEqual({
      total: 2,
      byStage: [
        { key: 'CONFIRMED', label: 'Confirmed, fee not paid', count: 1 },
        { key: 'UNKNOWN', label: 'Unknown', count: 1 },
      ],
    });
  });

  it('works out the averages from the first time each stage was reached', async () => {
    await fixtures();
    const { averages } = (await funnel('?kind=PAID')).body;
    // Applications 2 + 1 on six published deals; one revision over the two deals with content.
    expect(averages.applicationsPerPublishedDeal).toBe(0.5);
    expect(averages.revisionRequestsPerDeal).toBe(0.5);
    const days = (from: string, to: string) =>
      averages.daysBetweenStages.find(
        (p: { from: string; to: string }) => p.from === from && p.to === to,
      );
    expect(days('DRAFTED', 'PUBLISHED')).toMatchObject({
      days: 1,
      averageHours: 24,
      medianHours: 24,
      deals: 6,
    });
    // Deal F has no application row, so it has no time for the application stage.
    expect(days('PUBLISHED', 'APPLIED')).toMatchObject({ days: 1.5, deals: 2 });
    expect(days('APPLIED', 'CONFIRMED')).toMatchObject({ days: 2, deals: 2 });
    expect(days('CONFIRMED', 'FEE_PAID')).toMatchObject({ days: 1, deals: 2 });
    expect(days('FEE_PAID', 'ADVANCE_CONFIRMED')).toMatchObject({ days: 1.5, deals: 2 });
    expect(days('ADVANCE_CONFIRMED', 'CONTENT_UPLOADED')).toMatchObject({ days: 1.5, deals: 2 });
    // Deal A uploaded first 20 days ago, so the later upload after the revision is not used.
    expect(days('CONTENT_UPLOADED', 'APPROVED')).toMatchObject({ days: 2.5, deals: 2 });
    expect(days('APPROVED', 'COMPLETED')).toMatchObject({ days: 1.5, deals: 2 });
  });

  it('filters by the date the deal was created, in India Standard Time', async () => {
    const brand = await brandWithBilling();
    // 23:59:59 on 30 Sep and 00:00:00 on 1 Oct in India Standard Time.
    await insertDeal(brand.user.id, 'OPEN', { createdAt: new Date('2026-09-30T18:29:59Z') });
    await insertDeal(brand.user.id, 'OPEN', { createdAt: new Date('2026-09-30T18:30:00Z') });
    await insertDeal(brand.user.id, 'OPEN', { createdAt: new Date('2026-10-01T18:29:59Z') });
    await insertDeal(brand.user.id, 'OPEN', { createdAt: new Date('2026-10-01T18:30:00Z') });
    const res = await funnel('?from=2026-10-01&to=2026-10-01');
    expect(counts(res).DRAFTED).toBe(2);
    expect(res.body.range).toEqual({ from: '2026-10-01', to: '2026-10-01' });
    expect(counts(await funnel()).DRAFTED).toBe(4);
  });

  it('answers with zeros when there are no deals', async () => {
    const res = await funnel();
    expect(res.status).toBe(200);
    // Every deal type: the common stages alone, with no Advance confirmed and no Products received.
    expect(res.body.kind).toBe('ALL');
    expect(res.body.stages).toHaveLength(8);
    expect(res.body.cancelled).toEqual({ total: 0, byStage: [] });
    expect(res.body.averages.applicationsPerPublishedDeal).toBeNull();
  });

  it('refuses anyone without an owner session, and a bad query', async () => {
    const brand = await brandWithBilling();
    const admin = await adminUser();
    for (const cookie of [null, admin.cookie, brand.cookie]) {
      expect((await funnel('', cookie)).status).toBe(401);
    }
    expect((await funnel('?from=2026-10-01')).status).toBe(400);
    expect((await funnel('?from=2026-11-01&to=2026-10-01')).status).toBe(400);
    expect((await funnel('?surprise=1')).status).toBe(400);
  });
});
