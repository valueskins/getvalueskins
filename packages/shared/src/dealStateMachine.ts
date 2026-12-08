import type { DealKind, ShipmentStatus } from './enums.js';

export const DEAL_STATUSES = [
  'DRAFT',
  'OPEN',
  'CONFIRMED',
  'COMMISSION_PAID',
  'ADVANCE_PAID',
  'PRODUCT_RECEIVED',
  'CONTENT_UPLOADED',
  'REVISION_REQUESTED',
  'APPROVED',
  'COMPLETED',
  'CANCELLED',
] as const;

export type DealStatus = (typeof DEAL_STATUSES)[number];

/**
 * Who may perform a deal-status transition. Distinct from deal_events.actor_type
 * (USER | SYSTEM | ADMIN, see enums.ts) — that's how an audit-log row categorizes
 * an actor, not who is allowed to act. Mapping BRAND/CREATOR -> USER is the API's job.
 */
export const ACTOR_ROLES = ['BRAND', 'CREATOR', 'SYSTEM', 'ADMIN'] as const;

export type ActorRole = (typeof ACTOR_ROLES)[number];

export interface DealTransition {
  readonly from: DealStatus;
  readonly to: DealStatus;
  readonly roles: readonly ActorRole[];
  /** The deal kinds this row applies to (docs/BARTER_PLAN.md section 11). */
  readonly kinds: readonly DealKind[];
}

const ALL: readonly DealKind[] = ['PAID', 'BARTER_LOCATION', 'BARTER_PRODUCTS'];
const PAID: readonly DealKind[] = ['PAID'];
const LOCATION: readonly DealKind[] = ['BARTER_LOCATION'];
const PRODUCTS: readonly DealKind[] = ['BARTER_PRODUCTS'];
const BARTER: readonly DealKind[] = ['BARTER_LOCATION', 'BARTER_PRODUCTS'];

/**
 * The only allowed deal-status transitions (SPEC 5.2). DRAFT -> (deleted) is not
 * included: deleting a draft removes the row, it isn't a transition to another status.
 * Conditions that are not about the kind (money, returning the products) belong to the API.
 */
export const DEAL_TRANSITIONS: readonly DealTransition[] = [
  { from: 'DRAFT', to: 'OPEN', roles: ['BRAND'], kinds: ALL },
  { from: 'OPEN', to: 'CONFIRMED', roles: ['BRAND'], kinds: ALL },
  { from: 'OPEN', to: 'CANCELLED', roles: ['BRAND'], kinds: ALL },
  { from: 'CONFIRMED', to: 'COMMISSION_PAID', roles: ['SYSTEM'], kinds: ALL },
  { from: 'CONFIRMED', to: 'CANCELLED', roles: ['BRAND'], kinds: ALL },
  // The creator confirms the direct UPI payment arrived (REPLACEMENT_PLAN 2.1): never the brand's claim.
  { from: 'COMMISSION_PAID', to: 'ADVANCE_PAID', roles: ['CREATOR'], kinds: PAID },
  { from: 'COMMISSION_PAID', to: 'CONTENT_UPLOADED', roles: ['CREATOR'], kinds: LOCATION },
  { from: 'COMMISSION_PAID', to: 'PRODUCT_RECEIVED', roles: ['CREATOR'], kinds: PRODUCTS },
  { from: 'ADVANCE_PAID', to: 'CONTENT_UPLOADED', roles: ['CREATOR'], kinds: PAID },
  { from: 'PRODUCT_RECEIVED', to: 'CONTENT_UPLOADED', roles: ['CREATOR'], kinds: PRODUCTS },
  { from: 'CONTENT_UPLOADED', to: 'REVISION_REQUESTED', roles: ['BRAND'], kinds: ALL },
  { from: 'CONTENT_UPLOADED', to: 'APPROVED', roles: ['BRAND'], kinds: ALL },
  { from: 'CONTENT_UPLOADED', to: 'COMPLETED', roles: ['BRAND'], kinds: BARTER },
  { from: 'REVISION_REQUESTED', to: 'CONTENT_UPLOADED', roles: ['CREATOR'], kinds: ALL },
  { from: 'APPROVED', to: 'COMPLETED', roles: ['CREATOR'], kinds: ['PAID', 'BARTER_LOCATION'] },
  // Whoever finishes the last thing owed: the creator's money or the brand's returned products.
  { from: 'APPROVED', to: 'COMPLETED', roles: ['CREATOR', 'BRAND'], kinds: PRODUCTS },
  { from: 'COMMISSION_PAID', to: 'CANCELLED', roles: ['ADMIN'], kinds: ALL },
  { from: 'ADVANCE_PAID', to: 'CANCELLED', roles: ['ADMIN'], kinds: PAID },
  { from: 'PRODUCT_RECEIVED', to: 'CANCELLED', roles: ['ADMIN'], kinds: PRODUCTS },
  { from: 'CONTENT_UPLOADED', to: 'CANCELLED', roles: ['ADMIN'], kinds: ALL },
  { from: 'REVISION_REQUESTED', to: 'CANCELLED', roles: ['ADMIN'], kinds: ALL },
  { from: 'APPROVED', to: 'CANCELLED', roles: ['ADMIN'], kinds: ALL },
];

export function canTransition(
  from: DealStatus,
  to: DealStatus,
  actorRole: ActorRole,
  kind: DealKind = 'PAID',
): boolean {
  return DEAL_TRANSITIONS.some(
    (transition) =>
      transition.from === from &&
      transition.to === to &&
      transition.roles.includes(actorRole) &&
      transition.kinds.includes(kind),
  );
}

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

function parseValidCalendarDate(dateStr: string): CalendarDate | null {
  const match = CALENDAR_DATE_PATTERN.exec(dateStr);
  if (!match || match[1] === undefined || match[2] === undefined || match[3] === undefined) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const result = new Date(Date.UTC(year, month - 1, day));

  const isReal =
    result.getUTCFullYear() === year &&
    result.getUTCMonth() === month - 1 &&
    result.getUTCDate() === day;

  return isReal ? { year, month, day } : null;
}

/** True if `dateStr` is a real YYYY-MM-DD calendar date (e.g. rejects 2026-02-30). */
export function isValidCalendarDateString(dateStr: string): boolean {
  return parseValidCalendarDate(dateStr) !== null;
}

/**
 * The UTC instant of 23:59:59 IST on the given calendar date. IST is a fixed
 * UTC+5:30 offset with no DST, so this is plain arithmetic, no timezone library needed.
 */
export function endOfDayIST(dateStr: string): Date {
  const parsed = parseValidCalendarDate(dateStr);
  if (!parsed) {
    throw new RangeError(`endOfDayIST: "${dateStr}" is not a valid YYYY-MM-DD calendar date`);
  }

  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 18, 29, 59, 0));
}

/**
 * The calendar date (YYYY-MM-DD) it is in IST at `now`. A deal accepts applications
 * while its deadline date is on or after this date.
 */
export function todayIST(now: Date): string {
  const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The calendar date `days` after a YYYY-MM-DD date. */
export function addCalendarDays(date: string, days: number): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

export interface ApplicationsOpenInput {
  status: DealStatus;
  applicationDeadline: string;
}

export function applicationsOpen(deal: ApplicationsOpenInput, now: Date): boolean {
  return deal.status === 'OPEN' && now.getTime() < endOfDayIST(deal.applicationDeadline).getTime();
}

/** The statuses in which the content is still to be shared (docs/BARTER_PLAN.md sections 4 and 5). */
export const CONTENT_OVERDUE_STATUSES: Record<DealKind, readonly DealStatus[]> = {
  PAID: ['ADVANCE_PAID', 'REVISION_REQUESTED'],
  BARTER_LOCATION: ['COMMISSION_PAID', 'REVISION_REQUESTED'],
  BARTER_PRODUCTS: ['PRODUCT_RECEIVED', 'REVISION_REQUESTED'],
};

export interface ContentOverdueInput {
  status: DealStatus;
  contentUploadDeadline: string;
  /** `PAID` when missing. */
  kind?: DealKind;
}

export function contentOverdue(deal: ContentOverdueInput, now: Date): boolean {
  return (
    CONTENT_OVERDUE_STATUSES[deal.kind ?? 'PAID'].includes(deal.status) &&
    now.getTime() > endOfDayIST(deal.contentUploadDeadline).getTime()
  );
}

export interface ShippingOverdueInput {
  status: DealStatus;
  /** Set when the creator first gives an address; null before that. */
  shipByDate: string | null;
  /** `PAID` when missing. */
  kind?: DealKind;
  /** The status of the deal's latest shipment; missing or null when none is recorded. */
  latestShipment?: ShipmentStatus | null;
}

/**
 * The brand has not shipped in time (docs/BARTER_PLAN.md section 4 step 7): a products deal past its
 * ship-by date with no shipment waiting for the creator and none received. A received shipment moves
 * the deal on, so the status already covers it.
 */
export function shippingOverdue(deal: ShippingOverdueInput, now: Date): boolean {
  return (
    deal.kind === 'BARTER_PRODUCTS' &&
    deal.status === 'COMMISSION_PAID' &&
    deal.shipByDate !== null &&
    deal.latestShipment !== 'AWAITING_CONFIRMATION' &&
    deal.latestShipment !== 'RECEIVED' &&
    now.getTime() > endOfDayIST(deal.shipByDate).getTime()
  );
}
