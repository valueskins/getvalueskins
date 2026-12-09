import { OWNER_HEALTH_ROWS_SHOWN } from '@valueskins/shared';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import {
  directPayments,
  disputes,
  emailLog,
  ownerHiddenDeals,
  payments,
  webhookEvents,
} from '../../src/db/schema/index.js';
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

const MIN = 60 * 1000;
/** An instant written as India Standard Time wall-clock time. */
const ist = (wallClock: string) => new Date(`${wallClock}+05:30`);
const OCTOBER = '?from=2026-10-01&to=2026-10-31';
const IN_RANGE = ist('2026-10-05T12:00:00');
const BEFORE_RANGE = new Date('2026-09-30T18:29:59Z');
const FIRST_INSTANT = new Date('2026-09-30T18:30:00Z');
const AFTER_RANGE = new Date('2026-10-31T18:30:00Z');

beforeAll(async () => {
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  app = createApp(env, { now: () => NOW });
  owner = await ownerSessionCookie(env, NOW);
});
afterAll(closeDb);

const health = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/health${query}`, cookie ?? undefined);

async function world() {
  const brand = await brandWithBilling();
  const person = await creatorWithPayout('ACTIVE');
  const money = breakdownColumns();
  const deal = (status: Parameters<typeof insertDeal>[1] = 'COMMISSION_PAID') =>
    insertDeal(brand.user.id, status, { creatorId: person.user.id, commissionPaidAt: NOW });
  const hide = async (dealId: string) =>
    db.insert(ownerHiddenDeals).values({ dealId, hiddenAt: NOW });
  let n = 0;
  const failedPayment = (
    dealId: string,
    updatedAt: Date,
    status: 'FAILED' | 'CAPTURED' = 'FAILED',
  ) =>
    db.insert(payments).values({
      dealId,
      type: 'COMMISSION',
      amountPaise: money.commissionTotalPaise,
      razorpayOrderId: `order_${(n += 1)}`,
      status,
      failureReason: status === 'FAILED' ? 'Card declined' : null,
      updatedAt,
    });
  const notReceived = (dealId: string, disputedAt: Date, stage: 'ADVANCE' | 'FINAL' = 'ADVANCE') =>
    db.insert(directPayments).values({
      dealId,
      stage,
      amountPaise: money.advancePaise,
      reference: `REF${(n += 1)}`,
      paidToVpa: person.user.payoutVpa!,
      recordedBy: brand.user.id,
      recordedAt: disputedAt,
      disputedAt,
      disputeReason: 'Nothing arrived',
    });
  const email = (over: Partial<typeof emailLog.$inferInsert> & { createdAt: Date }) =>
    db.insert(emailLog).values({
      toEmail: 'someone@example.com',
      template: 'DEAL_CONFIRMED',
      subject: 'Subject',
      bodyText: 'Body',
      status: 'FAILED',
      ...over,
    });
  const webhook = (over: Partial<typeof webhookEvents.$inferInsert> & { receivedAt: Date }) =>
    db.insert(webhookEvents).values({
      id: `evt_${(n += 1)}`,
      eventType: 'payment.captured',
      payload: { marker: 'PAYLOAD-MARKER' },
      ...over,
    });
  return { brand, person, deal, hide, failedPayment, notReceived, email, webhook };
}

describe('GET /api/owner/health: open disputes', () => {
  it('counts open disputes right now, whatever the range, and not resolved or hidden ones', async () => {
    const w = await world();
    const open = await w.deal('APPROVED');
    const old = await w.deal('APPROVED');
    const resolved = await w.deal('APPROVED');
    const hidden = await w.deal('APPROVED');
    const raise = (dealId: string, over: Partial<typeof disputes.$inferInsert> = {}) =>
      db.insert(disputes).values({
        dealId,
        raisedById: w.brand.user.id,
        subject: `Subject ${dealId.slice(-4)}`,
        description: 'Details',
        ...over,
      });
    await raise(open.id, { createdAt: IN_RANGE });
    await raise(old.id, { createdAt: ist('2026-01-05T12:00:00') });
    await raise(resolved.id, { status: 'RESOLVED', resolution: 'Done', resolvedAt: NOW });
    await raise(hidden.id);
    await w.hide(hidden.id);

    for (const query of ['', OCTOBER, '?from=2026-03-01&to=2026-03-31']) {
      const res = await health(query);
      expect(res.status).toBe(200);
      expect(res.body.openDisputes.total).toBe(2);
    }
    const rows = (await health()).body.openDisputes.rows;
    expect(rows[0]).toMatchObject({ dealId: expect.any(String), shortId: expect.any(String) });
    expect(rows.map((r: { dealId: string }) => r.dealId).sort()).toEqual([open.id, old.id].sort());
    expect(rows.map((r: { raisedAt: string }) => r.raisedAt)).toEqual(
      [...rows.map((r: { raisedAt: string }) => r.raisedAt)].sort().reverse(),
    );
  });
});

describe('GET /api/owner/health: failed fee payments', () => {
  it('counts failed payments updated in the range, at India Standard Time midnight', async () => {
    const w = await world();
    const inside = await w.deal();
    const first = await w.deal();
    const before = await w.deal();
    const after = await w.deal();
    const captured = await w.deal();
    const hidden = await w.deal();
    await w.failedPayment(inside.id, IN_RANGE);
    await w.failedPayment(first.id, FIRST_INSTANT);
    await w.failedPayment(before.id, BEFORE_RANGE);
    await w.failedPayment(after.id, AFTER_RANGE);
    await w.failedPayment(captured.id, IN_RANGE, 'CAPTURED');
    await w.failedPayment(hidden.id, IN_RANGE);
    await w.hide(hidden.id);

    const res = await health(OCTOBER);
    expect(res.body.failedPayments.total).toBe(2);
    expect(res.body.failedPayments.rows.map((r: { dealId: string }) => r.dealId)).toEqual([
      inside.id,
      first.id,
    ]);
    expect(res.body.failedPayments.rows[0]).toMatchObject({
      shortId: inside.shortId,
      amountPaise: breakdownColumns().commissionTotalPaise,
      reason: 'Card declined',
      failedAt: IN_RANGE.toISOString(),
    });
    expect((await health()).body.failedPayments.total).toBe(4);
  });
});

describe('GET /api/owner/health: payments marked Not received', () => {
  it('counts by the day it was marked, not the confirmed ones, not hidden deals', async () => {
    const w = await world();
    const inside = await w.deal();
    const other = await w.deal('APPROVED');
    const before = await w.deal();
    const after = await w.deal();
    const hidden = await w.deal();
    const confirmed = await w.deal();
    await w.notReceived(inside.id, IN_RANGE);
    await w.notReceived(other.id, FIRST_INSTANT, 'FINAL');
    await w.notReceived(before.id, BEFORE_RANGE);
    await w.notReceived(after.id, AFTER_RANGE);
    await w.notReceived(hidden.id, IN_RANGE);
    await w.hide(hidden.id);
    await db.insert(directPayments).values({
      dealId: confirmed.id,
      stage: 'ADVANCE',
      amountPaise: 1_000,
      reference: 'CONFIRMED1',
      paidToVpa: w.person.user.payoutVpa!,
      recordedBy: w.brand.user.id,
      confirmedBy: w.person.user.id,
      confirmedAt: IN_RANGE,
    });

    const res = await health(OCTOBER);
    expect(res.body.notReceived.total).toBe(2);
    expect(res.body.notReceived.rows).toMatchObject([
      { dealId: inside.id, stage: 'ADVANCE', reason: 'Nothing arrived' },
      { dealId: other.id, stage: 'FINAL', reason: 'Nothing arrived' },
    ]);
    expect(JSON.stringify(res.body)).not.toContain(w.person.user.payoutVpa!);
  });
});

describe('GET /api/owner/health: failed emails', () => {
  it('counts failed emails by provider, with a bucket for none, and leaves out hidden deals', async () => {
    const w = await world();
    const plain = await w.deal();
    const hidden = await w.deal();
    await w.hide(hidden.id);
    await w.email({ createdAt: IN_RANGE, provider: 'resend', dealId: plain.id });
    await w.email({ createdAt: IN_RANGE, provider: 'resend' });
    await w.email({ createdAt: IN_RANGE, provider: 'brevo', dealId: plain.id });
    await w.email({ createdAt: IN_RANGE, provider: null });
    await w.email({ createdAt: IN_RANGE, provider: 'resend', dealId: hidden.id });
    await w.email({ createdAt: IN_RANGE, provider: 'resend', status: 'SENT' });
    await w.email({ createdAt: BEFORE_RANGE, provider: 'resend' });
    await w.email({ createdAt: AFTER_RANGE, provider: 'brevo' });

    const res = await health(OCTOBER);
    expect(res.body.failedEmails.total).toBe(4);
    expect(res.body.failedEmails.byProvider).toEqual([
      { provider: 'resend', count: 2 },
      { provider: 'brevo', count: 1 },
      { provider: null, count: 1 },
    ]);
    const withDeal = res.body.failedEmails.rows.filter((r: { dealId: string | null }) => r.dealId);
    expect(withDeal.map((r: { dealId: string }) => r.dealId)).toEqual([plain.id, plain.id]);
    expect(withDeal[0].shortId).toBe(plain.shortId);
    expect(res.body.failedEmails.rows).toHaveLength(4);
    expect(JSON.stringify(res.body)).not.toContain('someone@example.com');
  });

  it('shows the newest 10 and the true total', async () => {
    const w = await world();
    for (let i = 0; i < OWNER_HEALTH_ROWS_SHOWN + 2; i += 1) {
      await w.email({ createdAt: new Date(IN_RANGE.getTime() + i * MIN), provider: 'resend' });
    }
    const res = await health(OCTOBER);
    expect(res.body.failedEmails.total).toBe(OWNER_HEALTH_ROWS_SHOWN + 2);
    expect(res.body.failedEmails.rows).toHaveLength(OWNER_HEALTH_ROWS_SHOWN);
    expect(res.body.failedEmails.rows[0].createdAt).toBe(
      new Date(IN_RANGE.getTime() + (OWNER_HEALTH_ROWS_SHOWN + 1) * MIN).toISOString(),
    );
  });
});

describe('GET /api/owner/health: webhook events', () => {
  it('counts events with an error and events never processed, after a 2 minute grace', async () => {
    const w = await world();
    await w.webhook({ receivedAt: IN_RANGE, error: 'SECRET-ERROR-TEXT' });
    await w.webhook({ receivedAt: IN_RANGE, processedAt: IN_RANGE });
    await w.webhook({ receivedAt: new Date(NOW.getTime() - 3 * MIN) });
    // Still in flight: younger than the grace.
    await w.webhook({ receivedAt: new Date(NOW.getTime() - 30_000) });
    await w.webhook({ receivedAt: BEFORE_RANGE, error: 'old' });
    await w.webhook({ receivedAt: AFTER_RANGE, error: 'later' });

    const res = await health(OCTOBER);
    expect(res.body.webhooks.withError).toBe(1);
    expect(res.body.webhooks.neverProcessed).toBe(1);
    expect(res.body.webhooks.rows.map((r: { state: string }) => r.state)).toEqual([
      'NOT_PROCESSED',
      'ERROR',
    ]);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('SECRET-ERROR-TEXT');
    expect(text).not.toContain('PAYLOAD-MARKER');
    expect(text).not.toContain('payload');
  });
});

describe('GET /api/owner/health: all time, empty and access', () => {
  it('answers zeros for an empty database, for all time', async () => {
    const res = await health();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      kind: 'ALL',
      range: { from: null, to: null },
      openDisputes: { total: 0, rows: [] },
      failedPayments: { total: 0, rows: [] },
      notReceived: { total: 0, rows: [] },
      failedEmails: { total: 0, byProvider: [], rows: [] },
      webhooks: { withError: 0, neverProcessed: 0, rows: [] },
      shippingOverdue: { total: 0, rows: [] },
      productsNotReceived: { total: 0, rows: [] },
      returnsNotReceived: { total: 0, rows: [] },
      addressMissing: { total: 0, rows: [] },
    });
    expect((await health(OCTOBER)).body.range).toEqual({ from: '2026-10-01', to: '2026-10-31' });
  });

  it('refuses a bad query with 400 and anyone without an owner session with 401', async () => {
    const brand = await brandWithBilling();
    const admin = await adminUser();
    for (const cookie of [null, admin.cookie, brand.cookie]) {
      expect((await health('', cookie)).status).toBe(401);
    }
    expect((await health('?from=2026-10-01')).status).toBe(400);
    expect((await health('?from=2026-11-01&to=2026-10-01')).status).toBe(400);
    expect((await health('?page=2')).status).toBe(400);
  });
});
