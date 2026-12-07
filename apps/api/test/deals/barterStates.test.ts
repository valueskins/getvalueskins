import {
  BARTER_HAS_NO_ADVANCE,
  BARTER_LOCATION_CONTENT_CANNOT_BE_SHARED_NOW,
  BARTER_PRODUCTS_CONTENT_CANNOT_BE_SHARED_NOW,
  type DealKind,
  type DealStatus,
} from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { dealEvents, deals, directPayments, invoices } from '../../src/db/schema/index.js';
import { confirmPaymentReminderJob } from '../../src/jobs/confirmPaymentReminder.js';
import { contentOverdueJob } from '../../src/jobs/contentOverdue.js';
import { paymentDueReminderJob } from '../../src/jobs/paymentDueReminder.js';
import { reviewReminderJob } from '../../src/jobs/reviewReminder.js';
import { classifyProgress } from '../../src/owner/progress.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import {
  NOW,
  brandWithBilling,
  creatorWithPayout,
  http,
  insertBarterDeal,
  sentEmails,
} from '../helpers/deals.js';
import { DAY, HOUR, ago, insertRecord, jobCtx } from '../jobs/helpers.js';
import { confirmPayment, recordPayment } from '../payments/fixture.js';
import { buildTestEnv } from '../testEnv.js';

const api = http(createApp(buildTestEnv({ BARTER_DEALS_MODE: 'on' }), { now: () => NOW }));

beforeAll(resetDb);
beforeEach(truncateAll);
afterAll(closeDb);

const LINK = 'https://drive.google.com/file/d/barter/view';
type BarterKind = Exclude<DealKind, 'PAID'>;
const KINDS: BarterKind[] = ['BARTER_LOCATION', 'BARTER_PRODUCTS'];

async function setup(
  kind: BarterKind,
  status: DealStatus,
  money = 0,
  overrides: Parameters<typeof insertBarterDeal>[4] = {},
) {
  const brand = await brandWithBilling();
  const creator = await creatorWithPayout();
  const deal = await insertBarterDeal(brand.user.id, kind, status, money, {
    creatorId: creator.user.id,
    ...overrides,
  });
  return { brand, creator, deal };
}

const rowOf = async (id: string) => (await db.select().from(deals).where(eq(deals.id, id)))[0]!;
const upload = (cookie: string, id: string) =>
  api.send('post', `/api/deals/${id}/content`, cookie, { link: LINK });
const approve = (cookie: string, id: string) =>
  api.send('post', `/api/deals/${id}/approve`, cookie, {});
const info = (cookie: string, id: string) => api.get(`/api/deals/${id}/direct-payment`, cookie);
const detail = async (cookie: string, id: string) =>
  (await api.get(`/api/deals/${id}`, cookie)).body.deal;

describe('content after the fee', () => {
  it('a location creator uploads straight from COMMISSION_PAID', async () => {
    const { creator, deal } = await setup('BARTER_LOCATION', 'COMMISSION_PAID');
    const res = await upload(creator.cookie, deal.id);
    expect(res.status).toBe(200);
    expect(res.body.deal.status).toBe('CONTENT_UPLOADED');
  });

  it('a products creator uploads only once the products are received', async () => {
    const early = await setup('BARTER_PRODUCTS', 'COMMISSION_PAID');
    const refused = await upload(early.creator.cookie, early.deal.id);
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toBe(BARTER_PRODUCTS_CONTENT_CANNOT_BE_SHARED_NOW);

    const received = await setup('BARTER_PRODUCTS', 'PRODUCT_RECEIVED');
    expect((await upload(received.creator.cookie, received.deal.id)).body.deal.status).toBe(
      'CONTENT_UPLOADED',
    );
  });

  it('says when a location creator can share content', async () => {
    const { creator, deal } = await setup('BARTER_LOCATION', 'APPROVED', 500);
    const res = await upload(creator.cookie, deal.id);
    expect(res.body.error.message).toBe(BARTER_LOCATION_CONTENT_CANNOT_BE_SHARED_NOW);
  });
});

describe('approval with no money', () => {
  it.each(KINDS)('completes a %s deal at once and sends emails 8 and 10', async (kind) => {
    const { brand, creator, deal } = await setup(kind, 'CONTENT_UPLOADED');
    const res = await approve(brand.cookie, deal.id);

    expect(res.status).toBe(200);
    expect(await rowOf(deal.id)).toMatchObject({
      status: 'COMPLETED',
      approvedAt: NOW,
      completedAt: NOW,
    });
    const events = await db.select().from(dealEvents).where(eq(dealEvents.dealId, deal.id));
    expect(events).toMatchObject([{ fromStatus: 'CONTENT_UPLOADED', toStatus: 'COMPLETED' }]);

    const [approved] = await sentEmails('CONTENT_APPROVED');
    expect(approved).toMatchObject({ toEmail: creator.user.email });
    expect(approved?.bodyText).toContain('was approved. The deal is complete.');
    const reports = await sentEmails('DEAL_REPORT_READY');
    expect(reports.map((r) => r.toEmail).sort()).toEqual(
      [brand.user.email, creator.user.email].sort(),
    );
    const record = await api.get(`/api/deals/${deal.id}/documents/adp`, creator.cookie);
    expect(record.status).toBe(200);
  });

  it('two approvals at once: one wins', async () => {
    const { brand, deal } = await setup('BARTER_LOCATION', 'CONTENT_UPLOADED');
    const results = await Promise.all([
      approve(brand.cookie, deal.id),
      approve(brand.cookie, deal.id),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await sentEmails('CONTENT_APPROVED')).toHaveLength(1);
    expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(2);
  });
});

describe('approval with money', () => {
  it.each(KINDS)('waits for the payment, and the confirm completes a %s deal', async (kind) => {
    const { brand, creator, deal } = await setup(kind, 'CONTENT_UPLOADED', 500);
    expect((await approve(brand.cookie, deal.id)).status).toBe(200);
    expect(await rowOf(deal.id)).toMatchObject({ status: 'APPROVED', completedAt: null });
    const [approved] = await sentEmails('CONTENT_APPROVED');
    expect(approved?.bodyText).toContain('was approved. Waiting for the payment.');
    expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(0);

    expect((await info(brand.cookie, deal.id)).body).toMatchObject({
      blocked: null,
      stage: 'FINAL',
      amountPaise: 500_00,
    });
    const recorded = await recordPayment(api, brand, deal.id, 'FINAL');
    expect(recorded.status).toBe(201);
    expect((await rowOf(deal.id)).status).toBe('APPROVED');

    const confirmed = await confirmPayment(api, creator, recorded.body.directPayment.id);
    expect(confirmed.status).toBe(200);
    expect(await rowOf(deal.id)).toMatchObject({ status: 'COMPLETED', completedAt: NOW });
    expect(await db.select().from(invoices).where(eq(invoices.dealId, deal.id))).toHaveLength(1);
    const paid = await sentEmails('FINAL_PAYMENT_DONE');
    expect(paid).toHaveLength(2);
    expect(paid[0]?.subject).toMatch(/^Payment confirmed/);
    expect(paid[0]?.bodyText).toContain('confirmed the payment of ₹500.00');
    expect(paid[0]?.bodyText).not.toContain('final payment');
    expect(await sentEmails('DEAL_REPORT_READY')).toHaveLength(2);
  });

  it('two confirms at once: one wins', async () => {
    const { brand, creator, deal } = await setup('BARTER_PRODUCTS', 'APPROVED', 500);
    const recorded = await recordPayment(api, brand, deal.id, 'FINAL');
    const id = recorded.body.directPayment.id as string;
    const results = await Promise.all([
      confirmPayment(api, creator, id),
      confirmPayment(api, creator, id),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.select().from(invoices).where(eq(invoices.dealId, deal.id))).toHaveLength(1);
    expect(await sentEmails('FINAL_PAYMENT_DONE')).toHaveLength(2);
  });
});

describe('no advance on a barter deal', () => {
  it.each(KINDS)('%s: nothing is due after the fee and an advance is refused', async (kind) => {
    const { brand, creator, deal } = await setup(kind, 'COMMISSION_PAID', 500);
    expect((await info(brand.cookie, deal.id)).body).toMatchObject({
      blocked: 'not_due',
      stage: null,
      payee: null,
    });
    const refused = await recordPayment(api, brand, deal.id, 'ADVANCE');
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toBe(BARTER_HAS_NO_ADVANCE);
    expect(await db.select().from(directPayments)).toHaveLength(0);

    for (const session of [brand, creator]) {
      const view = await detail(session.cookie, deal.id);
      const actions = view.allowedActions.map((a: { action: string }) => a.action);
      expect(actions).not.toContain('PAY_ADVANCE');
      expect(actions).not.toContain('CONFIRM_PAYMENT_RECEIVED');
    }
  });
});

describe('what each side sees', () => {
  it('a location deal past its content date is overdue from COMMISSION_PAID', async () => {
    const { creator, deal } = await setup('BARTER_LOCATION', 'COMMISSION_PAID', 0, {
      contentUploadDeadline: '2026-10-08',
    });
    expect((await detail(creator.cookie, deal.id)).contentOverdue).toBe(true);
    const mine = await api.get('/api/deals/mine', creator.cookie);
    expect(mine.body.items[0]).toMatchObject({ yourTurn: true, nextStep: 'UPLOAD_CONTENT' });
  });

  it('an admin can cancel a products deal after the products arrived', async () => {
    const { deal } = await setup('BARTER_PRODUCTS', 'PRODUCT_RECEIVED');
    const admin = await adminUser();
    const res = await api.send('post', `/api/admin/deals/${deal.id}/cancel`, admin.cookie, {
      note: 'Dispute settled',
    });
    expect(res.status).toBe(200);
    expect((await rowOf(deal.id)).status).toBe('CANCELLED');
  });
});

describe('jobs by kind', () => {
  it('reminds about the payment only on an approved barter deal with money', async () => {
    const paidAt = { commissionPaidAt: ago(3 * DAY) };
    const approvedAt = { approvedAt: ago(3 * DAY) };
    await setup('BARTER_LOCATION', 'COMMISSION_PAID', 500, paidAt);
    await setup('BARTER_PRODUCTS', 'COMMISSION_PAID', 500, paidAt);
    await setup('BARTER_PRODUCTS', 'APPROVED', 0, approvedAt);
    const due = await setup('BARTER_LOCATION', 'APPROVED', 500, approvedAt);

    expect(await paymentDueReminderJob.run(jobCtx())).toMatchObject({ selected: 1, sent: 1 });
    const [row] = await sentEmails('DIRECT_PAYMENT_DUE_REMINDER');
    expect(row?.dealId).toBe(due.deal.id);
  });

  it('reminds the creator to confirm and the brand to review, as on paid deals', async () => {
    const pending = await setup('BARTER_LOCATION', 'APPROVED', 500);
    await insertRecord(pending.deal.id, pending.brand.user.id, 'FINAL', {
      recordedAt: ago(13 * HOUR),
    });
    const waiting = await setup('BARTER_PRODUCTS', 'CONTENT_UPLOADED', 0, {
      contentUploadedAt: ago(4 * DAY),
    });

    expect((await confirmPaymentReminderJob.run(jobCtx())).selected).toBe(1);
    expect((await reviewReminderJob.run(jobCtx())).selected).toBe(1);
    const [review] = await sentEmails('REVIEW_REMINDER');
    expect(review?.dealId).toBe(waiting.deal.id);
  });

  it('content overdue follows the deal kind', async () => {
    const late = { contentUploadDeadline: '2026-10-08' };
    const location = await setup('BARTER_LOCATION', 'COMMISSION_PAID', 0, late);
    const products = await setup('BARTER_PRODUCTS', 'PRODUCT_RECEIVED', 0, late);
    await setup('BARTER_PRODUCTS', 'COMMISSION_PAID', 0, late);

    expect((await contentOverdueJob.run(jobCtx())).selected).toBe(2);
    const rows = await sentEmails('CONTENT_OVERDUE');
    expect([...new Set(rows.map((r) => r.dealId))].sort()).toEqual(
      [location.deal.id, products.deal.id].sort(),
    );
  });
});

describe('owner money in progress', () => {
  const base = {
    commissionPaidAt: NOW,
    advancePaidAt: null,
    contentUploadedAt: null,
    approvedAt: null,
    revisionRequestedAt: null,
    unconfirmedAdvanceRecordedAt: null,
    unconfirmedFinalRecordedAt: null,
    openDisputeAt: null,
  };

  it('puts a barter deal after the fee in the content stage, never advance due', () => {
    expect(
      classifyProgress({ ...base, status: 'COMMISSION_PAID', kind: 'BARTER_LOCATION' })?.group,
    ).toBe('CONTENT');
    expect(
      classifyProgress({ ...base, status: 'PRODUCT_RECEIVED', kind: 'BARTER_PRODUCTS' })?.group,
    ).toBe('CONTENT');
    expect(classifyProgress({ ...base, status: 'COMMISSION_PAID' })?.group).toBe('ADVANCE_DUE');
  });
});
