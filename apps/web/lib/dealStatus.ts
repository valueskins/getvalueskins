import {
  DEAL_STATUS_LABEL,
  type DealKind,
  type DealNextStep,
  type DealStatus,
} from '@valueskins/shared';
import type { BadgeKind } from '@/components/ui/Callout';

/** Status labels and badges (DESIGN_HANDOFF section 4). Users never see the raw status. */
export const STATUS_LABEL: Record<DealStatus, string> = DEAL_STATUS_LABEL;

export const STATUS_BADGE: Record<DealStatus, BadgeKind> = {
  DRAFT: 'draft',
  OPEN: 'open',
  CONFIRMED: 'progress',
  COMMISSION_PAID: 'progress',
  ADVANCE_PAID: 'progress',
  PRODUCT_RECEIVED: 'progress',
  CONTENT_UPLOADED: 'progress',
  REVISION_REQUESTED: 'wait',
  APPROVED: 'ok',
  COMPLETED: 'done',
  CANCELLED: 'cancelled',
};

/** What the person whose turn it is does next, for list rows (`nextStep` from GET /deals/mine). */
export const NEXT_STEP_LABEL: Record<DealNextStep, { brand: string; creator: string }> = {
  PUBLISH: { brand: 'Publish the draft', creator: 'Waiting for the brand to publish' },
  WAIT_FOR_APPLICANTS: { brand: 'Waiting for applicants', creator: 'Waiting for applicants' },
  CONFIRM_CREATOR: {
    brand: 'Confirm a creator',
    creator: 'Waiting for the brand to pick a creator',
  },
  PAY_FEE: { brand: 'Pay the ValueSkins fee', creator: 'Waiting for the brand to pay the fee' },
  PAY_ADVANCE: {
    brand: 'Pay the 30% advance by UPI',
    creator: 'Waiting for the brand to pay the advance',
  },
  CONFIRM_PAYMENT: {
    brand: 'Waiting for the creator to confirm the payment',
    creator: 'Confirm the payment arrived',
  },
  ENTER_ADDRESS: {
    brand: 'Waiting for the shipping address',
    creator: 'Add your shipping address',
  },
  SHIP_PRODUCTS: {
    brand: 'Ship the products',
    creator: 'Waiting for the products to ship',
  },
  CONFIRM_PRODUCTS_RECEIVED: {
    brand: 'Waiting for the creator to receive the products',
    creator: 'Confirm the products arrived',
  },
  RECORD_RETURN: {
    brand: 'Waiting for the products to be sent back',
    creator: 'Send the products back',
  },
  CONFIRM_RETURN: {
    brand: 'Confirm the products came back',
    creator: 'Waiting for the brand to confirm the return',
  },
  UPLOAD_CONTENT: { brand: 'Waiting for the content', creator: 'Share your content' },
  REVIEW_CONTENT: { brand: 'Review the content', creator: 'Waiting for the review' },
  PAY_FINAL: {
    brand: 'Pay the final 70% by UPI',
    creator: 'Waiting for the brand to pay the final amount',
  },
};

/** A barter deal has one payment, so it has no "advance" or "final" wording. */
const BARTER_NEXT_STEP_LABEL: Partial<typeof NEXT_STEP_LABEL> = {
  CONFIRM_PAYMENT: {
    brand: 'Waiting for the creator to confirm the payment',
    creator: 'Confirm payment received',
  },
  PAY_FINAL: { brand: 'Pay the creator', creator: 'Waiting for the brand to pay you' },
};

export function nextStepLabel(
  step: DealNextStep,
  role: 'brand' | 'creator',
  kind: DealKind = 'PAID',
): string {
  const barter = kind === 'PAID' ? undefined : BARTER_NEXT_STEP_LABEL[step];
  return (barter ?? NEXT_STEP_LABEL[step])[role];
}

// The step bar comes from shared (SPEC 18), so the web, the PDFs and the emails agree.
export {
  STEP_LABELS,
  currentStepNumber,
  dealStep,
  dealSteps,
  type DealStep,
  type StepState,
} from '@valueskins/shared';
