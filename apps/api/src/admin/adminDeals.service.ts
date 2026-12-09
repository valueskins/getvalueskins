import {
  ADMIN_CANCEL_WINDOW,
  canTransition,
  computeAdminDealActions,
  contentOverdue,
  shippingOverdue,
  type AdminCancelInput,
  type AdminDealDetailResponse,
  type AdminDealListQuery,
  type AdminDealListResponse,
  type DealDetail,
} from '@valueskins/shared';
import { and, count, desc, eq, exists, inArray, like, lt, or, sql, type SQL } from 'drizzle-orm';
import type { AuthenticatedUser } from '../auth/types.js';
import type { ApiContext } from '../context.js';
import { db } from '../db/client.js';
import { deals, directPayments, disputes, users } from '../db/schema/index.js';
import { findDeal, notFound, parseId } from '../deals/access.js';
import { buildDealDetail } from '../deals/dealDetail.js';
import { loadParties, toSummary } from '../deals/dealView.js';
import { loadProducts } from '../deals/products.js';
import { decodeCursor, encodeCursor } from '../deals/cursor.js';
import { escapeLike, loadDealActivity } from './dealActivity.js';
import { cancellationEmailTasks } from '../deals/lifecycle.service.js';
import { transitionDeal, type Deal } from '../deals/stateMachine.js';
import { standingShipment } from '../shipping/shipmentView.js';
import { AppError } from '../errors/AppError.js';

/**
 * GET /admin/deals: newest first, optional status and deal type, short id search (prefix,
 * case-insensitive).
 * Each item carries the marks the table shows: an open dispute, content or shipping past its date, and a
 * payment waiting for the creator. `total` counts every deal that matches the filters, not just
 * this page.
 */
export async function listAdminDeals(
  ctx: ApiContext,
  query: AdminDealListQuery,
): Promise<AdminDealListResponse> {
  const filters: SQL[] = [];
  if (query.status) filters.push(eq(deals.status, query.status));
  if (query.kind) filters.push(eq(deals.kind, query.kind));
  if (query.q) filters.push(like(deals.shortId, `${escapeLike(query.q.toUpperCase())}%`));
  const pageConditions = [...filters];
  if (query.cursor) {
    pageConditions.push(lt(deals.id, decodeCursor(query.cursor, { needsTime: false }).i));
  }

  // A recorded payment the creator has not confirmed or refused, for the stage the deal is due on.
  const awaitingRecord = db
    .select({ one: sql`1` })
    .from(directPayments)
    .where(
      and(
        eq(directPayments.dealId, deals.id),
        sql`${directPayments.confirmedAt} is null`,
        sql`${directPayments.disputedAt} is null`,
        or(
          and(eq(directPayments.stage, 'ADVANCE'), eq(deals.status, 'COMMISSION_PAID')),
          and(eq(directPayments.stage, 'FINAL'), eq(deals.status, 'APPROVED')),
        ),
      ),
    );
  const openDispute = db
    .select({ one: sql`1` })
    .from(disputes)
    .where(and(eq(disputes.dealId, deals.id), eq(disputes.status, 'OPEN')));

  const [rows, [totalRow]] = await Promise.all([
    db
      .select({
        deal: deals,
        hasOpenDispute: exists(openDispute),
        awaitingConfirmation: exists(awaitingRecord),
        hasStandingShipment: exists(standingShipment()),
      })
      .from(deals)
      .where(pageConditions.length > 0 ? and(...pageConditions) : undefined)
      .orderBy(desc(deals.id))
      .limit(query.limit + 1),
    db
      .select({ value: count() })
      .from(deals)
      .where(filters.length > 0 ? and(...filters) : undefined),
  ]);
  const now = ctx.now();

  const page = rows.slice(0, query.limit);
  const parties = await loadParties(
    page.flatMap(({ deal: d }) => (d.creatorId ? [d.brandId, d.creatorId] : [d.brandId])),
  );
  const last = page[page.length - 1];
  const products = await loadProducts(page.map(({ deal: d }) => d.id));
  return {
    items: page.map(({ deal, hasOpenDispute, awaitingConfirmation, hasStandingShipment }) => {
      const brand = parties.get(deal.brandId);
      if (!brand) throw new Error(`deal ${deal.id} has no brand row`);
      return {
        ...toSummary(deal, brand, products.get(deal.id)),
        creator: deal.creatorId ? (parties.get(deal.creatorId) ?? null) : null,
        hasOpenDispute: Boolean(hasOpenDispute),
        awaitingConfirmation: Boolean(awaitingConfirmation),
        contentOverdue: contentOverdue(
          {
            status: deal.status,
            kind: deal.kind,
            contentUploadDeadline: deal.contentUploadDeadline ?? '9999-12-31',
          },
          now,
        ),
        shippingOverdue: shippingOverdue(
          {
            status: deal.status,
            kind: deal.kind,
            shipByDate: deal.shipByDate,
            latestShipment: hasStandingShipment ? 'AWAITING_CONFIRMATION' : null,
          },
          now,
        ),
        updatedAt: deal.updatedAt.toISOString(),
      };
    }),
    nextCursor: rows.length > query.limit && last ? encodeCursor({ i: last.deal.id }) : null,
    total: totalRow?.value ?? 0,
  };
}

/** GET /admin/deals/:id: the deal with everything an admin needs to act on it (SPEC 12). */
export async function getAdminDealDetail(
  ctx: ApiContext,
  admin: AuthenticatedUser,
  rawId: unknown,
): Promise<AdminDealDetailResponse> {
  const deal = await findDeal(parseId(rawId));
  if (!deal) throw notFound();

  const [detail, activity] = await Promise.all([
    buildDealDetail(deal, admin, ctx.now(), ctx.env),
    loadDealActivity(deal),
  ]);

  // Each party's address, for admins only (SPEC 12). A deleted account has none.
  const partyIds = deal.creatorId ? [deal.brandId, deal.creatorId] : [deal.brandId];
  const emailRowsById = new Map(
    (
      await db
        .select({ id: users.id, email: users.email, deletedAt: users.deletedAt })
        .from(users)
        .where(inArray(users.id, partyIds))
    ).map((u) => [u.id, u.deletedAt ? null : u.email]),
  );
  const withEmail = (party: DealDetail['brand']) => ({
    ...party,
    email: emailRowsById.get(party.id) ?? null,
  });

  return {
    deal: detail,
    adminActions: computeAdminDealActions({
      status: deal.status,
      kind: deal.kind,
      emailCount: activity.emails.length,
    }),
    parties: {
      brand: withEmail(detail.brand),
      creator: detail.creator ? withEmail(detail.creator) : null,
    },
    ...activity,
  };
}

/**
 * POST /admin/deals/:id/cancel (SPEC 5.2, 12): the admin override from COMMISSION_PAID to APPROVED.
 * The note is the cancellation reason and the event's note; the optional refund reference is kept
 * in the deal event's metadata and shown as its own field. No money moves here: the advance and final were paid directly by
 * UPI outside ValueSkins, and the fee is refunded by hand in the Razorpay dashboard if at all.
 */
export async function adminCancelDeal(
  ctx: ApiContext,
  admin: AuthenticatedUser,
  rawId: unknown,
  input: AdminCancelInput,
): Promise<Deal> {
  const deal = await findDeal(parseId(rawId));
  if (!deal) throw notFound();
  // SPEC 5.2: only after the fee and before COMPLETED. Earlier stages are the brand's to cancel.
  if (!canTransition(deal.status, 'CANCELLED', 'ADMIN', deal.kind)) {
    throw new AppError('INVALID_TRANSITION', 409, ADMIN_CANCEL_WINDOW);
  }

  return transitionDeal({
    dealId: deal.id,
    from: deal.status,
    to: 'CANCELLED',
    actor: { role: 'ADMIN', id: admin.id },
    patch: {
      cancelledAt: ctx.now(),
      cancelledById: admin.id,
      cancelledByRole: 'ADMIN',
      cancellationReason: input.note,
    },
    // The refund reference is its own field on the event (metadata), not text in the note.
    note: input.note,
    metadata: { adminCancel: true, refundReference: input.refundReference ?? null },
    // The commission was paid before the advance, so it is always kept.
    afterCommit: cancellationEmailTasks(ctx, input.note, true),
  });
}
