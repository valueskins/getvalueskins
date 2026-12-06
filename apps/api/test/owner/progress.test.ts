import { OWNER_PROGRESS_DEALS_SHOWN, OWNER_PROGRESS_GROUPS } from '@valueskins/shared';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import {
  dealEvents,
  directPayments,
  disputes,
  ownerHiddenDeals,
} from '../../src/db/schema/index.js';
import { classifyProgress, daysSince, type ProgressInput } from '../../src/owner/progress.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import {
  NOW,
  brandWithBilling,
  breakdownColumns,
  creatorWithPayout,
  http,
  insertDeal,
} from '../helpers/deals.js';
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

const inProgress = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/in-progress${query}`, cookie ?? undefined);

type Group = {
  key: string;
  count: number;
  owedPaise: number;
  deals: { id: string; owedPaise: number; daysInStage: number; shortId: string }[];
};
const group = (res: { body: { groups: Group[] } }, key: string) =>
  res.body.groups.find((g) => g.key === key)!;

describe('classifyProgress and daysSince (pure)', () => {
  const base: ProgressInput = {
    status: 'COMMISSION_PAID',
    commissionPaidAt: ago(10),
    advancePaidAt: null,
    contentUploadedAt: null,
    approvedAt: null,
    revisionRequestedAt: null,
    unconfirmedAdvanceRecordedAt: null,
    unconfirmedFinalRecordedAt: null,
    openDisputeAt: null,
  };

  it('puts each owed status in its group with the moment it began', () => {
    expect(classifyProgress(base)).toEqual({ group: 'ADVANCE_DUE', since: ago(10) });
    expect(classifyProgress({ ...base, unconfirmedAdvanceRecordedAt: ago(2) })).toEqual({
      group: 'ADVANCE_RECORDED',
      since: ago(2),
    });
    expect(classifyProgress({ ...base, status: 'ADVANCE_PAID', advancePaidAt: ago(4) })).toEqual({
      group: 'ADVANCE_PAID',
      since: ago(4),
    });
    expect(
      classifyProgress({ ...base, status: 'CONTENT_UPLOADED', contentUploadedAt: ago(3) }),
    ).toEqual({ group: 'CONTENT', since: ago(3) });
    expect(
      classifyProgress({ ...base, status: 'REVISION_REQUESTED', revisionRequestedAt: ago(6) }),
    ).toEqual({ group: 'CONTENT', since: ago(6) });
    expect(classifyProgress({ ...base, status: 'APPROVED', approvedAt: ago(7) })).toEqual({
      group: 'FINAL_DUE',
      since: ago(7),
    });
    expect(
      classifyProgress({
        ...base,
        status: 'APPROVED',
        approvedAt: ago(7),
        unconfirmedFinalRecordedAt: ago(1),
      }),
    ).toEqual({ group: 'FINAL_RECORDED', since: ago(1) });
  });

  it('puts a deal with an open dispute in Disputed only, whatever its stage', () => {
    for (const status of [
      'COMMISSION_PAID',
      'ADVANCE_PAID',
      'CONTENT_UPLOADED',
      'REVISION_REQUESTED',
      'APPROVED',
    ] as const) {
      expect(classifyProgress({ ...base, status, openDisputeAt: ago(8) })).toEqual({
        group: 'DISPUTED',
        since: ago(8),
      });
    }
  });

  it('leaves out every status where nothing is owed', () => {
    for (const status of ['DRAFT', 'OPEN', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const) {
      expect(classifyProgress({ ...base, status, openDisputeAt: ago(1) })).toBeNull();
    }
  });

  it('counts whole days and never goes below zero', () => {
    expect(daysSince(ago(5), NOW)).toBe(5);
    expect(daysSince(new Date(NOW.getTime() - DAY + 1), NOW)).toBe(0);
    expect(daysSince(new Date(NOW.getTime() + DAY), NOW)).toBe(0);
  });
});

describe('GET /api/owner/in-progress', () => {
  async function fixtures() {
    const brand = await brandWithBilling({ username: 'progressbrand' });
    const person = await creatorWithPayout('ACTIVE', { username: 'progresscreator' });
    const money = breakdownColumns();
    const deal = (status: Parameters<typeof insertDeal>[1], over = {}) =>
      insertDeal(brand.user.id, status, {
        creatorId: person.user.id,
        commissionPaidAt: ago(20),
        ...over,
      });
    const record = (
      dealId: string,
      stage: 'ADVANCE' | 'FINAL',
      over: Partial<typeof directPayments.$inferInsert> = {},
    ) =>
      db.insert(directPayments).values({
        dealId,
        stage,
        amountPaise: stage === 'ADVANCE' ? money.advancePaise : money.finalPaise,
        reference: `REF-${dealId.slice(-6)}-${stage}`,
        paidToVpa: person.user.payoutVpa!,
        recordedBy: brand.user.id,
        recordedAt: ago(2),
        ...over,
      });
    const confirmedAdvance = (dealId: string) =>
      record(dealId, 'ADVANCE', { confirmedBy: person.user.id, confirmedAt: ago(15) });

    const d1 = await deal('COMMISSION_PAID', { commissionPaidAt: ago(5) });
    const d2 = await deal('COMMISSION_PAID', { commissionPaidAt: ago(9) });
    await record(d2.id, 'ADVANCE', { recordedAt: ago(2) });
    // "Not received" is not live: the deal stays in Advance due, counted from the fee date.
    const d3 = await deal('COMMISSION_PAID', { commissionPaidAt: ago(9) });
    await record(d3.id, 'ADVANCE', {
      recordedAt: ago(3),
      disputedAt: ago(1),
      disputeReason: 'Nothing arrived',
    });
    const d4 = await deal('ADVANCE_PAID', { advancePaidAt: ago(4) });
    await confirmedAdvance(d4.id);
    const d5 = await deal('CONTENT_UPLOADED', { contentUploadedAt: ago(3) });
    await confirmedAdvance(d5.id);
    const d6 = await deal('REVISION_REQUESTED');
    await confirmedAdvance(d6.id);
    await db.insert(dealEvents).values([
      {
        dealId: d6.id,
        fromStatus: 'CONTENT_UPLOADED',
        toStatus: 'REVISION_REQUESTED',
        actorType: 'USER',
        createdAt: ago(6),
      },
      // A payment note on the same status is not a change of status and is not counted.
      {
        dealId: d6.id,
        fromStatus: 'REVISION_REQUESTED',
        toStatus: 'REVISION_REQUESTED',
        actorType: 'USER',
        createdAt: ago(0.5),
      },
    ]);
    const d7 = await deal('APPROVED', { approvedAt: ago(7) });
    await confirmedAdvance(d7.id);
    const d8 = await deal('APPROVED', { approvedAt: ago(7) });
    await confirmedAdvance(d8.id);
    await record(d8.id, 'FINAL', { recordedAt: ago(1) });
    const d9 = await deal('ADVANCE_PAID', { advancePaidAt: ago(12) });
    await confirmedAdvance(d9.id);
    await db.insert(disputes).values({
      dealId: d9.id,
      raisedById: brand.user.id,
      subject: 'Content never arrived',
      description: 'Details',
      createdAt: ago(8),
    });
    const d10 = await deal('ADVANCE_PAID', { advancePaidAt: ago(11) });
    await confirmedAdvance(d10.id);
    await db.insert(disputes).values({
      dealId: d10.id,
      raisedById: brand.user.id,
      subject: 'Settled',
      description: 'Details',
      status: 'RESOLVED',
      resolution: 'Done',
      resolvedAt: ago(2),
    });

    // Nothing is owed on these, or they are hidden.
    await deal('COMPLETED');
    await deal('CANCELLED', { cancelledAt: ago(2) });
    await deal('CONFIRMED', { commissionPaidAt: null });
    const hidden = await deal('APPROVED', { approvedAt: ago(30) });
    await db.insert(ownerHiddenDeals).values({ dealId: hidden.id, hiddenAt: NOW });
    const hiddenDisputed = await deal('ADVANCE_PAID', { advancePaidAt: ago(30) });
    await db.insert(disputes).values({
      dealId: hiddenDisputed.id,
      raisedById: brand.user.id,
      subject: 'Hidden',
      description: 'Details',
    });
    await db.insert(ownerHiddenDeals).values({ dealId: hiddenDisputed.id, hiddenAt: NOW });
    return { brand, person, money, ids: { d1, d2, d3, d4, d5, d6, d7, d8, d9, d10 } };
  }

  it('puts each deal in its group with the amount still owed and the days in the stage', async () => {
    const { money, ids } = await fixtures();
    const C = money.creatorAmountPaise;
    const A = money.advancePaise;
    expect(money.finalPaise).toBe(C - A);

    const res = await inProgress();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.groups.map((g: Group) => g.key)).toEqual(
      OWNER_PROGRESS_GROUPS.map((g) => g.key),
    );

    const summary = (key: string) => {
      const g = group(res, key);
      return {
        count: g.count,
        owed: g.owedPaise,
        deals: g.deals.map((d) => [d.id, d.owedPaise, d.daysInStage]),
      };
    };
    expect(summary('ADVANCE_DUE')).toEqual({
      count: 2,
      owed: 2 * C,
      // Longest waiting first: d3 (9 days) before d1 (5 days).
      deals: [
        [ids.d3.id, C, 9],
        [ids.d1.id, C, 5],
      ],
    });
    expect(summary('ADVANCE_RECORDED')).toEqual({
      count: 1,
      owed: C,
      deals: [[ids.d2.id, C, 2]],
    });
    expect(summary('ADVANCE_PAID')).toEqual({
      count: 2,
      owed: 2 * (C - A),
      // The deal with a resolved dispute is back in its stage; d10 has waited longer than d4.
      deals: [
        [ids.d10.id, C - A, 11],
        [ids.d4.id, C - A, 4],
      ],
    });
    expect(summary('CONTENT')).toEqual({
      count: 2,
      owed: 2 * (C - A),
      deals: [
        [ids.d6.id, C - A, 6],
        [ids.d5.id, C - A, 3],
      ],
    });
    expect(summary('FINAL_DUE')).toEqual({ count: 1, owed: C - A, deals: [[ids.d7.id, C - A, 7]] });
    expect(summary('FINAL_RECORDED')).toEqual({
      count: 1,
      owed: C - A,
      deals: [[ids.d8.id, C - A, 1]],
    });
    expect(summary('DISPUTED')).toEqual({ count: 1, owed: C - A, deals: [[ids.d9.id, C - A, 8]] });
  });

  it('adds the groups up to the total, counting no deal twice', async () => {
    const { money } = await fixtures();
    const res = await inProgress();
    const C = money.creatorAmountPaise;
    const A = money.advancePaise;
    expect(res.body.totalCount).toBe(10);
    expect(res.body.totalOwedPaise).toBe(3 * C + 7 * (C - A));
    const groups = res.body.groups as Group[];
    expect(groups.reduce((n, g) => n + g.count, 0)).toBe(res.body.totalCount);
    expect(groups.reduce((n, g) => n + g.owedPaise, 0)).toBe(res.body.totalOwedPaise);
    const all = groups.flatMap((g) => g.deals.map((d) => d.id));
    expect(new Set(all).size).toBe(all.length);
  });

  it('leaves out deals that are hidden, paid in full, cancelled or without a paid fee', async () => {
    await fixtures();
    const res = await inProgress();
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('Hidden');
    expect(res.body.totalCount).toBe(10);
  });

  it('shows at most 50 deals in a group, longest waiting first, with the real count', async () => {
    const brand = await brandWithBilling();
    const person = await creatorWithPayout('ACTIVE');
    for (let i = 0; i < OWNER_PROGRESS_DEALS_SHOWN + 2; i += 1) {
      await insertDeal(brand.user.id, 'COMMISSION_PAID', {
        creatorId: person.user.id,
        commissionPaidAt: ago(1 + i),
      });
    }
    const res = await inProgress();
    const due = group(res, 'ADVANCE_DUE');
    expect(due.count).toBe(OWNER_PROGRESS_DEALS_SHOWN + 2);
    expect(due.deals).toHaveLength(OWNER_PROGRESS_DEALS_SHOWN);
    expect(due.deals[0]!.daysInStage).toBe(OWNER_PROGRESS_DEALS_SHOWN + 2);
    expect(due.owedPaise).toBe(
      (OWNER_PROGRESS_DEALS_SHOWN + 2) * breakdownColumns().creatorAmountPaise,
    );
    expect(res.body.totalCount).toBe(OWNER_PROGRESS_DEALS_SHOWN + 2);
  });

  it('answers empty groups when nothing is owed', async () => {
    const res = await inProgress();
    expect(res.body.totalCount).toBe(0);
    expect(res.body.totalOwedPaise).toBe(0);
    expect(res.body.groups).toHaveLength(7);
    expect(res.body.groups.every((g: Group) => g.count === 0 && g.deals.length === 0)).toBe(true);
  });

  it('never returns a UPI ID, masked or not', async () => {
    const { person } = await fixtures();
    const text = JSON.stringify((await inProgress()).body);
    const vpa = person.user.payoutVpa!;
    expect(text).not.toContain(vpa);
    expect(text).not.toContain(vpa.split('@')[0]!);
    expect(text).not.toContain('@okaxis');
    expect(text.toLowerCase()).not.toContain('vpa');
  });

  it('refuses anyone without an owner session, and any query field', async () => {
    const brand = await brandWithBilling();
    const admin = await adminUser();
    for (const cookie of [null, admin.cookie, brand.cookie]) {
      expect((await inProgress('', cookie)).status).toBe(401);
    }
    expect((await inProgress('?from=2026-10-01')).status).toBe(400);
    expect((await inProgress('?surprise=1')).status).toBe(400);
  });
});
