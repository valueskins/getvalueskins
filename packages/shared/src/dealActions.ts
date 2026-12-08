import {
  ADD_BILLING_TO_PUBLISH,
  BARTER_NOT_OPEN,
  ALREADY_APPLIED_MESSAGE,
  APPLICATIONS_CLOSED,
  CANCELLATION_NOT_POSSIBLE_AFTER_FEE,
  ADD_UPI_TO_APPLY,
  NO_APPLICATIONS_YET,
  PAYMENTS_NOT_OPEN,
  POSTING_NOT_OPEN,
  CREATOR_HAS_NO_UPI,
  CREATOR_NOT_AGREED_TO_SHARE_UPI,
  DISPUTE_ALREADY_OPEN,
  NO_PAYMENT_RECORDED_YET,
  WAITING_FOR_CREATOR_TO_CONFIRM,
  UPLOAD_LIMIT_REACHED,
  UPLOAD_AFTER_PRODUCTS_RECEIVED,
  ADDRESS_LOCKED_BY_SHIPMENT,
  NO_ADDRESS_TO_SHIP_TO,
  NO_SHIPMENT_TO_CONFIRM,
  SHIPMENT_WAITING_FOR_CREATOR,
  NO_RETURN_TO_CONFIRM,
  RETURN_ALREADY_CONFIRMED,
  RETURN_WAITING_FOR_BRAND,
} from './copy.js';
import { MAX_CONTENT_UPLOADS_PER_DEAL } from './config.js';
import { canTransition, type DealStatus } from './dealStateMachine.js';
import { dueStageFor } from './dealTurn.js';
import type { DealKind, ReturnStatus, ShipmentStatus } from './enums.js';

/** Actions that have an endpoint today. */
export const DEAL_ACTIONS = [
  'EDIT_DRAFT',
  'DELETE_DRAFT',
  'PUBLISH',
  'CONFIRM_CREATOR',
  'CANCEL',
  'APPLY',
  'PAY_COMMISSION',
  'PAY_ADVANCE',
  'PAY_FINAL',
  'CONFIRM_PAYMENT_RECEIVED',
  'ENTER_ADDRESS',
  'CHANGE_ADDRESS',
  'SHIP_PRODUCTS',
  'CONFIRM_PRODUCTS_RECEIVED',
  'RECORD_RETURN',
  'CONFIRM_RETURN',
  'UPLOAD_CONTENT',
  'SEND_FEEDBACK',
  'APPROVE',
  'RAISE_DISPUTE',
] as const;

export type DealAction = (typeof DEAL_ACTIONS)[number];

export interface DealActionState {
  action: DealAction;
  enabled: boolean;
  /** Why the action is disabled (SPEC 18: every disabled action says why). Null when enabled. */
  reason: string | null;
}

/** What a creator's saved payout details allow (REPLACEMENT_PLAN 2.1). */
export type CreatorPayoutStatus = 'SET' | 'NO_UPI' | 'NO_CONSENT';

export interface DealActionsInput {
  status: DealStatus;
  /**
   * BRAND_OWNER: the deal's brand. CONFIRMED_CREATOR: the creator the deal was confirmed with.
   * CREATOR: any other creator looking at the deal. NONE: everyone else, admins included.
   */
  viewer: 'BRAND_OWNER' | 'CONFIRMED_CREATOR' | 'CREATOR' | 'NONE';
  /** Content links uploaded so far (SPEC 13: at most 20 per deal). */
  uploadCount: number;
  applicationsOpen: boolean;
  applicationCount: number;
  /** The creator viewer already has an application on this deal. */
  hasApplied: boolean;
  /** The creator viewer has saved a UPI ID, a name and consent (REPLACEMENT_PLAN 2.1). */
  payoutSet: boolean;
  /** The deal has a confirmed creator (a cancelled deal may never have had one). */
  hasCreator: boolean;
  /**
   * The deal's confirmed creator's payout details (the brand pays to them): saved with consent,
   * no UPI ID or name, or a UPI ID without consent. Null when the viewer cannot know.
   */
  creatorPayout: CreatorPayoutStatus | null;
  /** A dispute on the deal is open (SPEC 12): another cannot be raised until it is resolved. */
  hasOpenDispute: boolean;
  /** A direct payment for the stage that is due is recorded and waits for the creator. */
  pendingRecord: boolean;
  hasBilling: boolean;
  /** Messages from validateDealForPublish for the draft, empty when it is ready. */
  publishIssues: readonly string[];
  /** PAYMENTS_MODE is open for the viewer (SPEC 19). Closed disables PAY_COMMISSION. */
  paymentsOpen: boolean;
  /** DEAL_POSTING_MODE is open for the viewer (SPEC 19). Closed disables PUBLISH. */
  postingOpen: boolean;
  /** The deal's kind; `PAID` when missing. */
  kind?: DealKind;
  /** BARTER_DEALS_MODE is open for the viewer. Closed disables editing, publishing and applying to a barter deal. */
  barterOpen?: boolean;
  /** The deal has money for the creator, who needs a UPI ID to apply. True when missing. */
  needsPayout?: boolean;
  /** Products deal: the creator has given a shipping address. False when missing. */
  hasAddress?: boolean;
  /** Products deal: the status of the latest shipment; missing or null when none is recorded. */
  latestShipment?: ShipmentStatus | null;
  /** Products deal marked "return": the products must come back. False when missing. */
  mustReturn?: boolean;
  /** The status of the latest return; missing or null when none is recorded. */
  latestReturn?: ReturnStatus | null;
  /** The creator has confirmed the final payment, on a deal that is still waiting for the return. */
  moneyConfirmed?: boolean;
}

function isBarter(input: DealActionsInput): boolean {
  return input.kind !== undefined && input.kind !== 'PAID';
}

function barterClosed(input: DealActionsInput): boolean {
  return isBarter(input) && input.barterOpen !== true;
}

/** The fee is paid, so only an admin can cancel (REPLACEMENT_PLAN 2.6). */
const FEE_PAID_STATUSES: readonly DealStatus[] = [
  'COMMISSION_PAID',
  'ADVANCE_PAID',
  'PRODUCT_RECEIVED',
  'CONTENT_UPLOADED',
  'REVISION_REQUESTED',
  'APPROVED',
];

const CANCELLABLE_STATUSES: readonly DealStatus[] = ['OPEN', 'CONFIRMED'];

/**
 * SPEC 12: a dispute can be raised from CONFIRMED onward, so the deal needs a confirmed creator
 * and must be past OPEN. A deal cancelled before a creator was confirmed has nothing to dispute.
 */
export function disputeAllowed(status: DealStatus, hasCreator: boolean): boolean {
  return hasCreator && status !== 'DRAFT' && status !== 'OPEN';
}

function on(action: DealAction): DealActionState {
  return { action, enabled: true, reason: null };
}

function off(action: DealAction, reason: string): DealActionState {
  return { action, enabled: false, reason };
}

/** The actions the viewer can take, or sees disabled with a reason, on a deal right now (SPEC 5.2, 5.4, 5.5, 18). */
export function computeDealActions(input: DealActionsInput): DealActionState[] {
  if (input.viewer === 'BRAND_OWNER') return withDispute(input, brandActions(input));
  if (input.viewer === 'CONFIRMED_CREATOR') {
    return withDispute(input, confirmedCreatorActions(input));
  }
  if (input.viewer === 'CREATOR') return creatorActions(input);
  return [];
}

/** Both parties can raise a dispute once the deal allows it; otherwise the action is not listed. */
function withDispute(input: DealActionsInput, actions: DealActionState[]): DealActionState[] {
  if (!disputeAllowed(input.status, input.hasCreator)) return actions;
  return [
    ...actions,
    input.hasOpenDispute ? off('RAISE_DISPUTE', DISPUTE_ALREADY_OPEN) : on('RAISE_DISPUTE'),
  ];
}

function brandActions(input: DealActionsInput): DealActionState[] {
  const { status } = input;
  if (status === 'DRAFT') {
    let publish = on('PUBLISH');
    if (!input.postingOpen) publish = off('PUBLISH', POSTING_NOT_OPEN);
    else if (barterClosed(input)) publish = off('PUBLISH', BARTER_NOT_OPEN);
    else if (!input.hasBilling) publish = off('PUBLISH', ADD_BILLING_TO_PUBLISH);
    else if (input.publishIssues[0] !== undefined) publish = off('PUBLISH', input.publishIssues[0]);
    const edit = barterClosed(input) ? off('EDIT_DRAFT', BARTER_NOT_OPEN) : on('EDIT_DRAFT');
    return [edit, on('DELETE_DRAFT'), publish];
  }

  const actions: DealActionState[] = [];
  if (status === 'CONFIRMED') actions.push(feeAction(input));
  if (awaitsProducts(input)) actions.push(shipAction(input));
  const stage = dueStage(input);
  if (stage) actions.push(payAction(stage === 'ADVANCE' ? 'PAY_ADVANCE' : 'PAY_FINAL', input));
  if (status === 'CONTENT_UPLOADED') actions.push(on('SEND_FEEDBACK'), on('APPROVE'));
  if (awaitsReturn(input)) actions.push(confirmReturnAction(input));
  if (status === 'OPEN') {
    actions.push(
      input.applicationCount > 0
        ? on('CONFIRM_CREATOR')
        : off('CONFIRM_CREATOR', NO_APPLICATIONS_YET),
    );
  }
  if (CANCELLABLE_STATUSES.includes(status)) {
    actions.push(on('CANCEL'));
  } else if (FEE_PAID_STATUSES.includes(status)) {
    actions.push(off('CANCEL', CANCELLATION_NOT_POSSIBLE_AFTER_FEE));
  }
  return actions;
}

/** The fee is paid on a products deal and the creator has not received the products. */
function awaitsProducts(input: DealActionsInput): boolean {
  return input.status === 'COMMISSION_PAID' && input.kind === 'BARTER_PRODUCTS';
}

function shipAction(input: DealActionsInput): DealActionState {
  if (input.latestShipment === 'AWAITING_CONFIRMATION') {
    return off('SHIP_PRODUCTS', SHIPMENT_WAITING_FOR_CREATOR);
  }
  return input.hasAddress ? on('SHIP_PRODUCTS') : off('SHIP_PRODUCTS', NO_ADDRESS_TO_SHIP_TO);
}

/**
 * Entering is for the first save, changing for every one after it. A recorded shipment, received or
 * not, fixes the address (docs/BARTER_PLAN.md section 4).
 */
function addressAction(input: DealActionsInput): DealActionState {
  if (input.latestShipment) return off('CHANGE_ADDRESS', ADDRESS_LOCKED_BY_SHIPMENT);
  return input.hasAddress ? on('CHANGE_ADDRESS') : on('ENTER_ADDRESS');
}

/** Approved on a "return" deal: the products are due back, or were and the money is not confirmed. */
function awaitsReturn(input: DealActionsInput): boolean {
  return input.status === 'APPROVED' && input.mustReturn === true;
}

function recordReturnAction(input: DealActionsInput): DealActionState {
  if (input.latestReturn === 'RETURNED') return off('RECORD_RETURN', RETURN_ALREADY_CONFIRMED);
  if (input.latestReturn === 'AWAITING_CONFIRMATION') {
    return off('RECORD_RETURN', RETURN_WAITING_FOR_BRAND);
  }
  return on('RECORD_RETURN');
}

function confirmReturnAction(input: DealActionsInput): DealActionState {
  if (input.latestReturn === 'RETURNED') return off('CONFIRM_RETURN', RETURN_ALREADY_CONFIRMED);
  return input.latestReturn === 'AWAITING_CONFIRMATION'
    ? on('CONFIRM_RETURN')
    : off('CONFIRM_RETURN', NO_RETURN_TO_CONFIRM);
}

/** The direct payment the deal is waiting for: none on a barter deal with no money. */
function dueStage(input: DealActionsInput) {
  if (isBarter(input) && input.needsPayout === false) return null;
  if (input.status === 'APPROVED' && input.moneyConfirmed) return null;
  return dueStageFor(input.status, input.kind);
}

/** A barter fee cannot be paid yet: the steps after the fee are not built (SPEC 9a). */
function feeAction(input: DealActionsInput): DealActionState {
  if (isBarter(input)) return off('PAY_COMMISSION', BARTER_NOT_OPEN);
  return input.paymentsOpen ? on('PAY_COMMISSION') : off('PAY_COMMISSION', PAYMENTS_NOT_OPEN);
}

/** PAY_ADVANCE and PAY_FINAL mean "pay by UPI and record it" (REPLACEMENT_PLAN 2.1). */
function payAction(action: 'PAY_ADVANCE' | 'PAY_FINAL', input: DealActionsInput): DealActionState {
  if (input.pendingRecord) return off(action, WAITING_FOR_CREATOR_TO_CONFIRM);
  if (input.creatorPayout === 'NO_CONSENT') return off(action, CREATOR_NOT_AGREED_TO_SHARE_UPI);
  if (input.creatorPayout !== 'SET') return off(action, CREATOR_HAS_NO_UPI);
  return on(action);
}

function creatorActions(input: DealActionsInput): DealActionState[] {
  if (input.status !== 'OPEN') return [];
  if (input.hasApplied) return [off('APPLY', ALREADY_APPLIED_MESSAGE)];
  if (!input.applicationsOpen) return [off('APPLY', APPLICATIONS_CLOSED)];
  if (barterClosed(input)) return [off('APPLY', BARTER_NOT_OPEN)];
  if (input.needsPayout !== false && !input.payoutSet) return [off('APPLY', ADD_UPI_TO_APPLY)];
  return [on('APPLY')];
}

function confirmPaymentAction(input: DealActionsInput): DealActionState {
  return input.pendingRecord
    ? on('CONFIRM_PAYMENT_RECEIVED')
    : off('CONFIRM_PAYMENT_RECEIVED', NO_PAYMENT_RECORDED_YET);
}

function confirmedCreatorActions(input: DealActionsInput): DealActionState[] {
  const actions: DealActionState[] = [];
  if (dueStage(input)) actions.push(confirmPaymentAction(input));
  if (awaitsReturn(input)) actions.push(recordReturnAction(input));
  if (actions.length > 0) return actions;
  if (canTransition(input.status, 'CONTENT_UPLOADED', 'CREATOR', input.kind)) {
    return [
      input.uploadCount >= MAX_CONTENT_UPLOADS_PER_DEAL
        ? off('UPLOAD_CONTENT', UPLOAD_LIMIT_REACHED)
        : on('UPLOAD_CONTENT'),
    ];
  }
  if (awaitsProducts(input)) {
    return [
      addressAction(input),
      input.latestShipment === 'AWAITING_CONFIRMATION'
        ? on('CONFIRM_PRODUCTS_RECEIVED')
        : off('CONFIRM_PRODUCTS_RECEIVED', NO_SHIPMENT_TO_CONFIRM),
      off('UPLOAD_CONTENT', UPLOAD_AFTER_PRODUCTS_RECEIVED),
    ];
  }
  return [];
}
