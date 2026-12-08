import { mustReturnProducts } from './barterOutstanding.js';
import type { DealStatus } from './dealStateMachine.js';
import type {
  DealKind,
  DirectPaymentStage,
  ProductDisposition,
  ReturnStatus,
  ShipmentStatus,
} from './enums.js';

/**
 * The step bar shown on every deal (SPEC 18). One place decides the steps, so the web, and later the
 * PDFs and emails, can never disagree. A paid deal has the 9 steps below; a barter deal has its own
 * (`barterSteps`). Steps never move back: Changes requested stays on Review.
 */
export const STEP_LABELS = [
  'Posted',
  'Creator confirmed',
  'Fee paid',
  'Advance confirmed',
  'Content shared',
  'Review',
  'Approved',
  'Final confirmed',
  'Completed',
] as const;

export type StepLabel = (typeof STEP_LABELS)[number];
export type BarterStepLabel =
  | 'Address added'
  | 'Products shipped'
  | 'Products received'
  | 'Payment confirmed'
  | 'Products returned';
export type StepState = 'done' | 'current' | 'todo' | 'stopped' | 'void';

export interface DealStep {
  label: StepLabel | BarterStepLabel;
  state: StepState;
  /** When the step was finished, if the deal records it. */
  at: string | null;
}

/** How many of the 9 steps a live deal has finished. */
const DONE_BY_STATUS: Record<Exclude<DealStatus, 'CANCELLED'>, number> = {
  DRAFT: 0,
  OPEN: 1,
  CONFIRMED: 2,
  COMMISSION_PAID: 3,
  ADVANCE_PAID: 4,
  PRODUCT_RECEIVED: 4,
  CONTENT_UPLOADED: 5,
  REVISION_REQUESTED: 5,
  APPROVED: 7,
  COMPLETED: 9,
};

/**
 * The step a deal in this status is on, 1 to 9 (9 once completed). Null for CANCELLED: where a
 * cancelled deal stopped depends on how far it got, which `dealSteps` reads from its timestamps.
 */
export function dealStep(status: DealStatus): number | null {
  if (status === 'CANCELLED') return null;
  return Math.min(DONE_BY_STATUS[status] + 1, STEP_LABELS.length);
}

/** The deal fields the bar needs. Dates are ISO strings, as the API sends them. */
export interface StepDates {
  status: DealStatus;
  publishedAt: string | null;
  confirmedAt: string | null;
  commissionPaidAt: string | null;
  advancePaidAt: string | null;
  contentUploadedAt: string | null;
  approvedAt: string | null;
  completedAt: string | null;
  /** `PAID` when missing. The fields below are read on a barter deal only. */
  kind?: DealKind;
  productDisposition?: ProductDisposition | null;
  creatorAmountPaise?: number | null;
  shippingAddress?: { entered: boolean } | null;
  shipments?: ReadonlyArray<{ status: ShipmentStatus; recordedAt: string }>;
  productReceivedAt?: string | null;
  directPayments?: ReadonlyArray<{
    stage: DirectPaymentStage;
    status: string;
    confirmedAt: string | null;
  }>;
  returns?: ReadonlyArray<{ status: ReturnStatus; returnedAt: string | null }>;
}

/** For a cancelled deal: how far it got, read from the timestamps it collected. */
function doneBeforeCancel(d: StepDates): number {
  if (d.approvedAt) return 7;
  if (d.contentUploadedAt) return 5;
  if (d.advancePaidAt) return 4;
  if (d.commissionPaidAt) return 3;
  if (d.confirmedAt) return 2;
  if (d.publishedAt) return 1;
  return 0;
}

/** The whole bar: finished steps with their dates, the current one, and the rest. */
export function dealSteps(d: StepDates): DealStep[] {
  if (d.kind !== undefined && d.kind !== 'PAID') return barterSteps(d);
  const dates = [
    d.publishedAt,
    d.confirmedAt,
    d.commissionPaidAt,
    d.advancePaidAt,
    d.contentUploadedAt,
    d.approvedAt,
    d.approvedAt,
    d.completedAt,
    d.completedAt,
  ];
  const cancelled = d.status === 'CANCELLED';
  const done = d.status === 'CANCELLED' ? doneBeforeCancel(d) : DONE_BY_STATUS[d.status];
  return STEP_LABELS.map((label, i) => {
    let state: StepState;
    if (i < done) state = 'done';
    else if (i === done) state = cancelled ? 'stopped' : 'current';
    else state = cancelled ? 'void' : 'todo';
    return { label, state, at: i < done ? (dates[i] ?? null) : null };
  });
}

interface Fact {
  label: DealStep['label'];
  done: boolean;
  at: string | null;
}

/**
 * The bar of a barter deal (docs/BARTER_PLAN.md sections 4 to 7). Each step is done from its own
 * fact. Up to the review they happen in order, so a later one also finishes the ones before it. The
 * payment and the return come after approval in either order.
 */
function barterSteps(d: StepDates): DealStep[] {
  const completed = d.status === 'COMPLETED';
  const fact = (label: Fact['label'], at: string | null | undefined, done?: boolean): Fact => ({
    label,
    done: done ?? Boolean(at),
    at: at ?? null,
  });
  const shipment = d.shipments?.find((s) => s.status !== 'NOT_RECEIVED');

  const inOrder: Fact[] = [
    fact('Posted', d.publishedAt),
    fact('Creator confirmed', d.confirmedAt),
    fact('Fee paid', d.commissionPaidAt),
    ...(d.kind === 'BARTER_PRODUCTS'
      ? [
          fact('Address added', null, d.shippingAddress?.entered === true),
          fact('Products shipped', shipment?.recordedAt),
          fact('Products received', d.productReceivedAt),
        ]
      : []),
    fact('Content shared', d.contentUploadedAt),
    fact('Review', d.approvedAt),
  ];
  for (let i = inOrder.length - 2; i >= 0; i--) {
    if (inOrder[i + 1]!.done) inOrder[i]!.done = true;
  }

  const facts = [...inOrder];
  if ((d.creatorAmountPaise ?? 0) > 0) {
    const paid = d.directPayments?.find((p) => p.stage === 'FINAL' && p.status === 'CONFIRMED');
    facts.push(fact('Payment confirmed', paid?.confirmedAt, completed || paid !== undefined));
  }
  if (mustReturnProducts({ kind: d.kind!, productDisposition: d.productDisposition ?? null })) {
    const back = d.returns?.find((r) => r.status === 'RETURNED');
    facts.push(fact('Products returned', back?.returnedAt, completed || back !== undefined));
  }
  facts.push(fact('Completed', d.completedAt, completed));

  const cancelled = d.status === 'CANCELLED';
  const next = facts.findIndex((f) => !f.done);
  return facts.map((f, i) => {
    let state: StepState;
    if (f.done) state = 'done';
    else if (i === next) state = cancelled ? 'stopped' : 'current';
    else state = cancelled ? 'void' : 'todo';
    return { label: f.label, state, at: f.done ? f.at : null };
  });
}

/** 1-based number of the current (or stopped) step, the last one when completed. */
export function currentStepNumber(steps: DealStep[]): number {
  const i = steps.findIndex((s) => s.state === 'current' || s.state === 'stopped');
  return i === -1 ? steps.length : i + 1;
}
