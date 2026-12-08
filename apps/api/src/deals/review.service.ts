import {
  APPROVAL_NOT_POSSIBLE_NOW,
  BARTER_LOCATION_CONTENT_CANNOT_BE_SHARED_NOW,
  BARTER_PRODUCTS_CONTENT_CANNOT_BE_SHARED_NOW,
  CONTENT_CANNOT_BE_SHARED_NOW,
  FEEDBACK_NOT_POSSIBLE_NOW,
  MAX_CONTENT_UPLOADS_PER_DEAL,
  UPLOAD_LIMIT_REACHED,
  barterOutstanding,
  mustReturnProducts,
  type BarterOwed,
  canTransition,
  type DealKind,
} from '@valueskins/shared';
import type { AuthenticatedUser } from '../auth/types.js';
import type { ApiContext } from '../context.js';
import { contentUploads } from '../db/schema/index.js';
import { dealReportTasks } from '../directPayments/directPaymentEmails.js';
import { emailOf } from '../email/recipients.js';
import { send } from '../email/send.js';
import { AppError } from '../errors/AppError.js';
import { findDeal, loadOwnedDeal, notFound, parseId } from './access.js';
import { transitionDeal, type Deal } from './stateMachine.js';

/** The deal is not where this action needs it. The message says when it is possible, never a status. */
function wrongStatus(message: string): AppError {
  return new AppError('WRONG_DEAL_STATUS', 409, message);
}

const CANNOT_SHARE_CONTENT: Record<DealKind, string> = {
  PAID: CONTENT_CANNOT_BE_SHARED_NOW,
  BARTER_LOCATION: BARTER_LOCATION_CONTENT_CANNOT_BE_SHARED_NOW,
  BARTER_PRODUCTS: BARTER_PRODUCTS_CONTENT_CANNOT_BE_SHARED_NOW,
};

/**
 * POST /deals/:id/content (SPEC 5.5 phase 6): the confirmed creator pastes a Drive link, from
 * the statuses the state machine allows for the deal's kind. Every link is kept in content_uploads, so a
 * re-upload never erases the history. At most 20 per deal (SPEC 13). Email 6 to the brand.
 */
export async function uploadContent(
  ctx: ApiContext,
  user: AuthenticatedUser,
  rawId: unknown,
  link: string,
): Promise<Deal> {
  const deal = await findDeal(parseId(rawId));
  if (!deal || deal.creatorId !== user.id) throw notFound();
  if (!canTransition(deal.status, 'CONTENT_UPLOADED', 'CREATOR', deal.kind)) {
    throw wrongStatus(CANNOT_SHARE_CONTENT[deal.kind]);
  }
  const now = ctx.now();

  return transitionDeal({
    dealId: deal.id,
    from: deal.status,
    to: 'CONTENT_UPLOADED',
    actor: { role: 'CREATOR', id: user.id },
    prepare: async (_tx, current) => {
      if (current.uploadCount >= MAX_CONTENT_UPLOADS_PER_DEAL) {
        throw new AppError('UPLOAD_LIMIT_REACHED', 429, UPLOAD_LIMIT_REACHED);
      }
      return { contentLink: link, contentUploadedAt: now, uploadCount: current.uploadCount + 1 };
    },
    within: async (tx, updated) => {
      await tx.insert(contentUploads).values({ dealId: updated.id, link, uploadedAt: now });
    },
    afterCommit: [
      async (uploaded) => {
        const to = await emailOf(uploaded.brandId);
        if (!to) return;
        await send(
          'CONTENT_UPLOADED',
          to,
          { dealShortId: uploaded.shortId, dealTitle: uploaded.title ?? '', contentLink: link },
          ctx.env,
          { dealId: uploaded.id, userId: uploaded.brandId },
        );
      },
    ],
  });
}

/**
 * POST /deals/:id/feedback (phase 7): the brand asks for changes on uploaded content. The
 * text is the deal event's note (that is where each round's feedback and time are kept for
 * the deal report); the deal row holds the latest. Email 7 to the creator.
 */
export async function sendFeedback(
  ctx: ApiContext,
  user: AuthenticatedUser,
  rawId: unknown,
  feedback: string,
): Promise<Deal> {
  const deal = await loadOwnedDeal(rawId, user.id);
  if (deal.status !== 'CONTENT_UPLOADED') throw wrongStatus(FEEDBACK_NOT_POSSIBLE_NOW);

  return transitionDeal({
    dealId: deal.id,
    from: 'CONTENT_UPLOADED',
    to: 'REVISION_REQUESTED',
    actor: { role: 'BRAND', id: user.id },
    note: feedback,
    prepare: async (_tx, current) => ({ feedback, revisionCount: current.revisionCount + 1 }),
    afterCommit: [
      async (revised) => {
        if (!revised.creatorId) return;
        const to = await emailOf(revised.creatorId);
        if (!to) return;
        await send(
          'CHANGES_REQUESTED',
          to,
          { dealShortId: revised.shortId, dealTitle: revised.title ?? '', feedback },
          ctx.env,
          { dealId: revised.id, userId: revised.creatorId },
        );
      },
    ],
  });
}

function approvedBarterState(owed: readonly BarterOwed[]) {
  if (owed.length === 2) return 'PAYMENT_AND_RETURN_DUE';
  if (owed[0] === 'RETURN') return 'RETURN_DUE';
  return owed[0] === 'PAYMENT' ? 'PAYMENT_DUE' : 'COMPLETE';
}

/**
 * POST /deals/:id/approve (phase 7): final approval. A barter deal with nothing still owed is
 * complete at once (docs/BARTER_PLAN.md section 6), and both get the deal record (email 10).
 * Otherwise the deal waits for the payment, the return or both. Email 8 to the creator says which.
 */
export async function approveContent(
  ctx: ApiContext,
  user: AuthenticatedUser,
  rawId: unknown,
): Promise<Deal> {
  const deal = await loadOwnedDeal(rawId, user.id);
  if (deal.status !== 'CONTENT_UPLOADED') throw wrongStatus(APPROVAL_NOT_POSSIBLE_NOW);

  const owed =
    deal.kind === 'PAID'
      ? null
      : barterOutstanding({
          hasMoney: (deal.finalPaise ?? 0) > 0,
          moneyConfirmed: false,
          mustReturn: mustReturnProducts(deal),
          returnConfirmed: false,
        });
  const completes = owed !== null && owed.length === 0;
  const now = ctx.now();

  const tellCreator = async (approved: Deal) => {
    if (!approved.creatorId) return;
    const to = await emailOf(approved.creatorId);
    if (!to) return;
    await send(
      'CONTENT_APPROVED',
      to,
      {
        dealShortId: approved.shortId,
        dealTitle: approved.title ?? '',
        ...(owed === null ? {} : { barter: approvedBarterState(owed) }),
      },
      ctx.env,
      { dealId: approved.id, userId: approved.creatorId },
    );
  };

  return transitionDeal({
    dealId: deal.id,
    from: 'CONTENT_UPLOADED',
    to: completes ? 'COMPLETED' : 'APPROVED',
    actor: { role: 'BRAND', id: user.id },
    patch: completes ? { approvedAt: now, completedAt: now } : { approvedAt: now },
    afterCommit: completes ? [tellCreator, ...dealReportTasks(ctx.env, ctx.now)] : [tellCreator],
  });
}
