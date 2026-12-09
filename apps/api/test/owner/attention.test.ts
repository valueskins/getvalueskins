import { OWNER_ATTENTION_DEAL_IDS } from '@valueskins/shared';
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

const DAY = 24 * 60 * 60 * 1000;
const MIN = 60 * 1000;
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

const attention = (query = '', cookie: string | null = owner) =>
  http(app).get(`/api/owner/attention${query}`, cookie ?? undefined);

type Item = {
  type: string;
  group: string | null;
  count: number;
  amountPaise: number | null;
  dealIds: string[];
};
const item = (body: { items: Item[] }, type: string, group: string | null = null) =>
  body.items.find((i) => i.type === type && i.group === group);

async function world() {
  const brand = await brandWithBilling();
  const person = await creatorWithPayout('ACTIVE');
  const money = breakdownColumns();
  const deal = (status: Parameters<typeof insertDeal>[1] = 'COMMISSION_PAID') =>
    insertDeal(brand.user.id, status, { creatorId: person.user.id, commissionPaidAt: ago(3) });
  const hide = (dealId: string) => db.insert(ownerHiddenDeals).values({ dealId, hiddenAt: NOW });
  let n = 0;
  const payment = (dealId: string, updatedAt: Date, status: 'FAILED' | 'CAPTURED' = 'FAILED') =>
    db.insert(payments).values({
      dealId,
      type: 'COMMISSION',
      amountPaise: money.commissionTotalPaise,
      razorpayOrderId: `order_${(n += 1)}`,
      status,
      failureReason: status === 'FAILED' ? 'Card declined' : null,
      updatedAt,
    });
  const record = (
    dealId: string,
    over: Partial<typeof directPayments.$inferInsert> & { recordedAt: Date },
  ) =>
    db.insert(directPayments).values({
      dealId,
      stage: 'ADVANCE',
      amountPaise: money.advancePaise,
      reference: `REF${(n += 1)}`,
      paidToVpa: person.user.payoutVpa!,
      recordedBy: brand.user.id,
      ...over,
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
  const dispute = (dealId: string, over: Partial<typeof disputes.$inferInsert> = {}) =>
    db.insert(disputes).values({
      dealId,
      raisedById: brand.user.id,
      subject: 'Subject',
      description: 'Details',
      ...over,
    });
  return { brand, person, money, deal, hide, payment, record, email, webhook, dispute };
}

describe('GET /api/owner/attention', () => {
  it('refuses a request without an owner session, an admin user session included', async () => {
    expect((await attention('', null)).status).toBe(401);
    const admin = await adminUser();
    expect((await attention('', admin.cookie)).status).toBe(401);
  });

  it('refuses any query field', async () => {
    expect((await attention('?from=2026-10-01&to=2026-10-31')).status).toBe(400);
    expect((await attention('?surprise=1')).status).toBe(400);
  });

  it('is an empty list when nothing needs the owner, and never cached', async () => {
    const res = await attention();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ kind: 'ALL', items: [] });
  });

  it('is empty when everything has been dealt with', async () => {
    const w = await world();
    const done = await w.deal('COMPLETED');
    await w.payment(done.id, ago(1), 'CAPTURED');
    await w.dispute(done.id, { status: 'RESOLVED', resolution: 'Done', resolvedAt: NOW });
    await w.email({ createdAt: ago(1), status: 'SENT', dealId: done.id });
    await w.webhook({ receivedAt: ago(1), processedAt: ago(1) });
    expect((await attention()).body).toEqual({ kind: 'ALL', items: [] });
  });

  it('lists the money owed for each stage with the deals and the amount', async () => {
    const w = await world();
    const due = await w.deal('COMMISSION_PAID');
    const final = await w.deal('APPROVED');
    const res = await attention();
    const advanceDue = item(res.body, 'OWED_TO_CREATORS', 'ADVANCE_DUE')!;
    expect(advanceDue).toEqual({
      type: 'OWED_TO_CREATORS',
      group: 'ADVANCE_DUE',
      count: 1,
      amountPaise: w.money.creatorAmountPaise,
      dealIds: [due.id],
    });
    expect(item(res.body, 'OWED_TO_CREATORS', 'FINAL_DUE')).toMatchObject({
      count: 1,
      dealIds: [final.id],
    });
    // A stage with nothing in it is not listed.
    expect(item(res.body, 'OWED_TO_CREATORS', 'CONTENT')).toBeUndefined();
    expect(res.body.items.every((i: Item) => i.count > 0)).toBe(true);
  });

  it('lists open disputes, failed fee payments, Not received, failed emails and webhook problems', async () => {
    const w = await world();
    const a = await w.deal('APPROVED');
    const b = await w.deal('APPROVED');
    await w.dispute(a.id);
    await w.dispute(b.id, { status: 'RESOLVED', resolution: 'Done', resolvedAt: NOW });
    await w.payment(a.id, ago(2));
    await w.payment(b.id, ago(1));
    const advance = await w.deal('COMMISSION_PAID');
    await w.record(advance.id, { recordedAt: ago(2), disputedAt: ago(1), disputeReason: 'No' });
    await w.email({ createdAt: ago(1), dealId: a.id });
    await w.email({ createdAt: ago(2) });
    await w.webhook({ receivedAt: ago(1), error: 'Boom' });
    await w.webhook({ receivedAt: new Date(NOW.getTime() - 5 * MIN) });

    const res = await attention();
    expect(item(res.body, 'OPEN_DISPUTES')).toMatchObject({
      count: 1,
      dealIds: [a.id],
      amountPaise: null,
    });
    expect(item(res.body, 'FAILED_FEE_PAYMENTS')).toMatchObject({
      count: 2,
      amountPaise: 2 * w.money.commissionTotalPaise,
    });
    expect(item(res.body, 'FAILED_FEE_PAYMENTS')!.dealIds.sort()).toEqual([a.id, b.id].sort());
    expect(item(res.body, 'NOT_RECEIVED')).toEqual({
      type: 'NOT_RECEIVED',
      group: null,
      count: 1,
      amountPaise: w.money.advancePaise,
      dealIds: [advance.id],
    });
    // The email with no deal counts but covers no deal.
    expect(item(res.body, 'FAILED_EMAILS')).toMatchObject({ count: 2, dealIds: [a.id] });
    expect(item(res.body, 'WEBHOOK_PROBLEMS')).toEqual({
      type: 'WEBHOOK_PROBLEMS',
      group: null,
      count: 2,
      amountPaise: null,
      dealIds: [],
    });
    // No payload, error text or address reaches the answer.
    expect(JSON.stringify(res.body)).not.toMatch(/PAYLOAD-MARKER|Boom|someone@example/);
  });

  it('leaves out hidden deals everywhere', async () => {
    const w = await world();
    const hidden = await w.deal('APPROVED');
    await w.hide(hidden.id);
    await w.dispute(hidden.id);
    await w.payment(hidden.id, ago(1));
    await w.record(hidden.id, { recordedAt: ago(2), disputedAt: ago(1), disputeReason: 'No' });
    await w.email({ createdAt: ago(1), dealId: hidden.id });
    expect((await attention()).body).toEqual({ kind: 'ALL', items: [] });
  });

  it('counts failed payments and emails for 7 days, at the edge, and webhooks for the same', async () => {
    const w = await world();
    const d = await w.deal('COMPLETED');
    const d2 = await w.deal('COMPLETED');
    const edge = new Date(NOW.getTime() - 7 * DAY);
    await w.payment(d.id, edge);
    await w.payment(d2.id, new Date(edge.getTime() - 1));
    await w.email({ createdAt: edge, dealId: d.id });
    await w.email({ createdAt: new Date(edge.getTime() - 1), dealId: d.id });
    await w.webhook({ receivedAt: edge, error: 'x' });
    await w.webhook({ receivedAt: new Date(edge.getTime() - 1), error: 'x' });
    const res = await attention();
    expect(item(res.body, 'FAILED_FEE_PAYMENTS')!.count).toBe(1);
    expect(item(res.body, 'FAILED_EMAILS')!.count).toBe(1);
    expect(item(res.body, 'WEBHOOK_PROBLEMS')!.count).toBe(1);
  });

  it('does not count a webhook event still inside the two minute grace, or a processed one', async () => {
    const w = await world();
    await w.webhook({ receivedAt: new Date(NOW.getTime() - 60 * 1000) });
    await w.webhook({ receivedAt: ago(1), processedAt: ago(1) });
    expect((await attention()).body).toEqual({ kind: 'ALL', items: [] });
  });

  it('stops listing a Not received payment once the brand records a new one for that stage', async () => {
    const w = await world();
    const d = await w.deal('COMMISSION_PAID');
    await w.record(d.id, { recordedAt: ago(3), disputedAt: ago(2), disputeReason: 'No' });
    expect(item((await attention()).body, 'NOT_RECEIVED')!.count).toBe(1);
    await w.record(d.id, { recordedAt: ago(1) });
    expect(item((await attention()).body, 'NOT_RECEIVED')).toBeUndefined();
    // The advance and the final are separate stages.
    const e = await w.deal('APPROVED');
    await w.record(e.id, {
      stage: 'FINAL',
      recordedAt: ago(3),
      disputedAt: ago(2),
      disputeReason: 'No',
    });
    await w.record(e.id, { stage: 'ADVANCE', recordedAt: ago(1) });
    expect(item((await attention()).body, 'NOT_RECEIVED')!.dealIds).toEqual([e.id]);
  });

  it('lists at most 50 deal ids but counts them all', async () => {
    const w = await world();
    for (let i = 0; i < OWNER_ATTENTION_DEAL_IDS + 3; i += 1) {
      const d = await w.deal('COMMISSION_PAID');
      void d;
    }
    const advanceDue = item((await attention()).body, 'OWED_TO_CREATORS', 'ADVANCE_DUE')!;
    expect(advanceDue.count).toBe(OWNER_ATTENTION_DEAL_IDS + 3);
    expect(advanceDue.dealIds).toHaveLength(OWNER_ATTENTION_DEAL_IDS);
    expect(new Set(advanceDue.dealIds).size).toBe(OWNER_ATTENTION_DEAL_IDS);
  });

  it('never contains a UPI ID', async () => {
    const w = await world();
    const d = await w.deal('COMMISSION_PAID');
    await w.record(d.id, { recordedAt: ago(2), disputedAt: ago(1), disputeReason: 'No' });
    expect(JSON.stringify((await attention()).body)).not.toContain(w.person.user.payoutVpa!);
  });
});
