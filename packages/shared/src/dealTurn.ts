import type { DealStatus } from './dealStateMachine.js';
import type { DealKind, DirectPaymentStage, ReturnStatus, ShipmentStatus } from './enums.js';

/**
 * What has to happen next on a deal, whoever the viewer is. `WAIT_FOR_APPLICANTS` has no actor:
 * nobody has to act until a creator applies.
 */
export const DEAL_NEXT_STEPS = [
  'PUBLISH',
  'WAIT_FOR_APPLICANTS',
  'CONFIRM_CREATOR',
  'PAY_FEE',
  'PAY_ADVANCE',
  'CONFIRM_PAYMENT',
  'ENTER_ADDRESS',
  'SHIP_PRODUCTS',
  'CONFIRM_PRODUCTS_RECEIVED',
  'UPLOAD_CONTENT',
  'REVIEW_CONTENT',
  'PAY_FINAL',
  'RECORD_RETURN',
  'CONFIRM_RETURN',
] as const;

export type DealNextStep = (typeof DEAL_NEXT_STEPS)[number];
export type TurnActor = 'BRAND' | 'CREATOR';

/** The direct payment a deal is waiting for, by status (REPLACEMENT_PLAN 2.1). */
export const DUE_STAGE_BY_STATUS: Partial<Record<DealStatus, DirectPaymentStage>> = {
  COMMISSION_PAID: 'ADVANCE',
  APPROVED: 'FINAL',
};

/** A barter deal never owes an advance (docs/BARTER_PLAN.md section 1). `PAID` when the kind is missing. */
export function dueStageFor(
  status: DealStatus,
  kind: DealKind = 'PAID',
): DirectPaymentStage | null {
  const stage = DUE_STAGE_BY_STATUS[status] ?? null;
  return stage === 'ADVANCE' && kind !== 'PAID' ? null : stage;
}

export interface DealTurnInput {
  status: DealStatus;
  /** Applications on the deal, of any status. */
  applicantCount: number;
  /** A direct payment for the due stage is recorded and waits for the creator. */
  pendingRecord: boolean;
  /** `PAID` when missing. */
  kind?: DealKind;
  /** The deal has money for the creator. True when missing. */
  hasMoney?: boolean;
  /** Products deal: the creator has given a shipping address. False when missing. */
  hasAddress?: boolean;
  /** Products deal: the status of the latest shipment; missing or null when none is recorded. */
  latestShipment?: ShipmentStatus | null;
  /** Products deal marked "return": the products must come back. False when missing. */
  mustReturn?: boolean;
  /** The status of the latest return; missing or null when none is recorded. */
  latestReturn?: ReturnStatus | null;
  /** The creator has confirmed the final payment, on a deal still waiting for the return. */
  moneyConfirmed?: boolean;
  /**
   * Who is asking. It matters only while an approved deal waits for both the money and the return,
   * when each side has something of its own to do.
   */
  viewer?: TurnActor;
}

export interface DealTurn {
  nextStep: DealNextStep | null;
  /** Who has to act, or null when nobody does (waiting for applicants, finished, cancelled). */
  actor: TurnActor | null;
}

/**
 * Pure: whose turn it is on a deal and what they do (SPEC 5.5). A turn that is blocked, for
 * example by a creator with no UPI ID, is still that person's turn: the deal page shows the reason.
 * `computeDealActions` is the permission rule; a test keeps the two in step.
 */
export function computeDealTurn(input: DealTurnInput): DealTurn {
  switch (input.status) {
    case 'DRAFT':
      return { nextStep: 'PUBLISH', actor: 'BRAND' };
    case 'OPEN':
      return input.applicantCount > 0
        ? { nextStep: 'CONFIRM_CREATOR', actor: 'BRAND' }
        : { nextStep: 'WAIT_FOR_APPLICANTS', actor: null };
    case 'CONFIRMED':
      return { nextStep: 'PAY_FEE', actor: 'BRAND' };
    case 'COMMISSION_PAID':
      if (input.kind === 'BARTER_LOCATION') return { nextStep: 'UPLOAD_CONTENT', actor: 'CREATOR' };
      if (input.kind === 'BARTER_PRODUCTS') {
        if (input.latestShipment === 'AWAITING_CONFIRMATION') {
          return { nextStep: 'CONFIRM_PRODUCTS_RECEIVED', actor: 'CREATOR' };
        }
        return input.hasAddress
          ? { nextStep: 'SHIP_PRODUCTS', actor: 'BRAND' }
          : { nextStep: 'ENTER_ADDRESS', actor: 'CREATOR' };
      }
      return input.pendingRecord
        ? { nextStep: 'CONFIRM_PAYMENT', actor: 'CREATOR' }
        : { nextStep: 'PAY_ADVANCE', actor: 'BRAND' };
    case 'PRODUCT_RECEIVED':
      // Only a products deal is ever here.
      return input.kind === 'BARTER_PRODUCTS'
        ? { nextStep: 'UPLOAD_CONTENT', actor: 'CREATOR' }
        : { nextStep: null, actor: null };
    case 'ADVANCE_PAID':
      // Only a paid deal is ever here.
      return (input.kind ?? 'PAID') === 'PAID'
        ? { nextStep: 'UPLOAD_CONTENT', actor: 'CREATOR' }
        : { nextStep: null, actor: null };
    case 'REVISION_REQUESTED':
      return { nextStep: 'UPLOAD_CONTENT', actor: 'CREATOR' };
    case 'CONTENT_UPLOADED':
      return { nextStep: 'REVIEW_CONTENT', actor: 'BRAND' };
    case 'APPROVED':
      return approvedTurn(input);
    case 'COMPLETED':
    case 'CANCELLED':
      return { nextStep: null, actor: null };
  }
}

/**
 * After approval up to two things are open, in any order: the money and, on a "return" deal, the
 * products. The viewer gets their own step, the money first; if they have none, the other side's.
 */
function approvedTurn(input: DealTurnInput): DealTurn {
  const open: DealTurn[] = [];
  // A barter deal with no money owes no payment.
  if (input.hasMoney !== false && !input.moneyConfirmed) {
    open.push(
      input.pendingRecord
        ? { nextStep: 'CONFIRM_PAYMENT', actor: 'CREATOR' }
        : { nextStep: 'PAY_FINAL', actor: 'BRAND' },
    );
  }
  if (input.mustReturn && input.latestReturn !== 'RETURNED') {
    open.push(
      input.latestReturn === 'AWAITING_CONFIRMATION'
        ? { nextStep: 'CONFIRM_RETURN', actor: 'BRAND' }
        : { nextStep: 'RECORD_RETURN', actor: 'CREATOR' },
    );
  }
  return (
    open.find((turn) => turn.actor === input.viewer) ?? open[0] ?? { nextStep: null, actor: null }
  );
}

/** True when the viewer is the one who has to act next. */
export function isYourTurn(turn: DealTurn, role: TurnActor): boolean {
  return turn.actor === role;
}
