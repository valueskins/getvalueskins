import {
  computeDealTurn,
  dueStageFor,
  mustReturnProducts,
  type DealAction,
  type DealActionState,
  type DealDetail,
  type DealKind,
  type DealTurn,
  type DirectPaymentView,
  type MeResponse,
} from '@valueskins/shared';

export type Viewer = 'brand' | 'creator' | 'other';

/** A deal without a kind is a paid one. */
export function isBarter(deal: { kind?: DealKind }): boolean {
  return (deal.kind ?? 'PAID') !== 'PAID';
}

/** How this person relates to the deal. Admin screens are W3; an admin here reads as "other". */
export function viewerOf(deal: DealDetail, me: MeResponse): Viewer {
  if (deal.brand.id === me.user.id) return 'brand';
  if (deal.creator?.id === me.user.id) return 'creator';
  return 'other';
}

/** The action as the API sent it, or undefined when it is not offered (then it is hidden). */
export function actionOf(deal: DealDetail, name: DealAction): DealActionState | undefined {
  return deal.allowedActions.find((a) => a.action === name);
}

/** The reason to show under a disabled control, or null when it can be used. */
export function reasonOf(action: DealActionState | undefined): string | null {
  if (!action) return null;
  return action.enabled ? null : (action.reason ?? 'Not available right now');
}

/** Records of the stage due now, oldest first. A barter deal never owes an advance. */
export function dueRecords(deal: DealDetail): DirectPaymentView[] {
  const stage = dueStageFor(deal.status, deal.kind);
  return stage ? deal.directPayments.filter((r) => r.stage === stage) : [];
}

/** The record waiting for the creator to confirm, if there is one. */
export function pendingRecord(deal: DealDetail): DirectPaymentView | null {
  return dueRecords(deal).find((r) => r.status === 'AWAITING_CONFIRMATION') ?? null;
}

/** The latest record the creator marked as not received, when no newer one is waiting. */
export function lastNotReceived(deal: DealDetail): DirectPaymentView | null {
  const records = dueRecords(deal);
  const last = records[records.length - 1];
  return last && last.status === 'DISPUTED' ? last : null;
}

export function at(username: string): string {
  return username === 'Deleted user' ? username : `@${username}`;
}

/** The creator has confirmed the final payment (a barter deal's one payment). */
export function moneyConfirmed(deal: DealDetail): boolean {
  return deal.directPayments.some((r) => r.stage === 'FINAL' && r.status === 'CONFIRMED');
}

/** Whose turn it is, by the shared rule the lists use (SPEC 5.5), from what the API sent. */
export function turnOf(deal: DealDetail, viewer: 'brand' | 'creator'): DealTurn {
  return computeDealTurn({
    status: deal.status,
    applicantCount: deal.applicationCount ?? 0,
    pendingRecord: pendingRecord(deal) !== null,
    kind: deal.kind,
    hasMoney: (deal.creatorAmountPaise ?? 0) > 0,
    hasAddress: deal.shippingAddress?.entered === true,
    latestShipment: deal.shipments?.at(-1)?.status ?? null,
    mustReturn: mustReturnProducts({
      kind: deal.kind ?? 'PAID',
      productDisposition: deal.productDisposition ?? null,
    }),
    latestReturn: deal.returns?.at(-1)?.status ?? null,
    moneyConfirmed: moneyConfirmed(deal),
    viewer: viewer === 'brand' ? 'BRAND' : 'CREATOR',
  });
}
