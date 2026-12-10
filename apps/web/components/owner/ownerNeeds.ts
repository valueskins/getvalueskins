import {
  OWNER_ATTENTION_DAYS,
  formatInr,
  type OwnerAttentionItem,
  type OwnerKindFilter,
  type OwnerProgressGroup,
  type OwnerProgressGroupKey,
} from '@valueskins/shared';
import type { IconName } from '@/components/ui/Icon';
import { ownerDealHref } from './ownerRange';

/** Whole rupees without the paise ("₹2,230"), and the paise only when there are some. */
export function rupeesText(paise: number): string {
  return formatInr(paise).replace(/\.00$/, '');
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** What is still to happen on the deals that creators are owed money on, by stage. */
const OWED_STAGE: Record<OwnerProgressGroupKey, string> = {
  ADVANCE_DUE: 'advance due',
  ADVANCE_RECORDED: 'advance paid, not confirmed yet',
  ADVANCE_PAID: 'content not uploaded yet',
  CONTENT: 'content stage',
  FINAL_DUE: 'final payment due',
  FINAL_RECORDED: 'final paid, not confirmed yet',
  DISPUTED: 'in a dispute',
};

/** The icon of an item. */
const ICONS: Record<OwnerAttentionItem['type'], IconName> = {
  OWED_TO_CREATORS: 'handshake',
  OPEN_DISPUTES: 'scales',
  FAILED_FEE_PAYMENTS: 'warning',
  NOT_RECEIVED: 'warningCircle',
  FAILED_EMAILS: 'envelope',
  WEBHOOK_PROBLEMS: 'gear',
  SHIPPING_OVERDUE: 'clock',
  PRODUCTS_NOT_RECEIVED: 'paperPlane',
  RETURNS_NOT_RECEIVED: 'tray',
  ADDRESS_MISSING: 'house',
};

/** The one-line sentence for an item of the "Needs you" panel (SPEC 12a). */
export function needsYouText(item: OwnerAttentionItem): string {
  const n = item.count;
  switch (item.type) {
    case 'OWED_TO_CREATORS': {
      const stage = OWED_STAGE[item.group ?? 'ADVANCE_DUE'];
      const owed =
        item.amountPaise === null
          ? 'owed to creators'
          : `${rupeesText(item.amountPaise)} owed to creators`;
      return `${n} ${plural(n, 'deal', 'deals')}: ${owed}, ${stage}`;
    }
    case 'OPEN_DISPUTES':
      return `${n} open ${plural(n, 'dispute', 'disputes')}`;
    case 'FAILED_FEE_PAYMENTS': {
      const total = item.amountPaise === null ? '' : `: ${rupeesText(item.amountPaise)}`;
      return `${n} fee ${plural(n, 'payment', 'payments')} failed in the last ${OWNER_ATTENTION_DAYS} days${total}`;
    }
    case 'NOT_RECEIVED':
      return `${n} ${plural(n, 'payment', 'payments')} to creators marked not received`;
    case 'FAILED_EMAILS':
      return `${n} ${plural(n, 'email', 'emails')} failed to send in the last ${OWNER_ATTENTION_DAYS} days`;
    case 'WEBHOOK_PROBLEMS':
      return `${n} Razorpay ${plural(n, 'event has', 'events have')} a problem`;
    case 'SHIPPING_OVERDUE':
      return `${n} products ${plural(n, 'deal is', 'deals are')} past ${plural(n, 'its', 'their')} ship-by date`;
    case 'PRODUCTS_NOT_RECEIVED':
      return `${n} ${plural(n, 'shipment', 'shipments')} marked not received`;
    case 'RETURNS_NOT_RECEIVED':
      return `${n} ${plural(n, 'return', 'returns')} not received back`;
    case 'ADDRESS_MISSING':
      return `${n} ${plural(n, 'creator has', 'creators have')} not added a shipping address after a day`;
  }
}

export const needsYouIcon = (item: OwnerAttentionItem): IconName => ICONS[item.type];

/**
 * Where an item's link goes (SPEC 12a). One deal opens its drawer. Several go to the tab that
 * shows them: money owed to Money, disputes, payments, emails and webhooks to Health, and the
 * barter alerts to the Deals tab filtered to the status those deals are in. The deal type stays;
 * the date range does not, because these items are "right now".
 */
export function needsYouHref(item: OwnerAttentionItem, kind: OwnerKindFilter): string {
  const kept = new URLSearchParams();
  if (kind !== 'ALL') kept.set('kind', kind);
  const only = item.dealIds[0];
  if (item.count === 1 && only && item.type !== 'WEBHOOK_PROBLEMS') {
    return ownerDealHref(only, kept);
  }
  const path = (to: string) => (kept.size > 0 ? `${to}?${kept.toString()}` : to);
  switch (item.type) {
    case 'OWED_TO_CREATORS':
      return path('/owner/money');
    case 'SHIPPING_OVERDUE':
    case 'PRODUCTS_NOT_RECEIVED':
    case 'ADDRESS_MISSING':
      return productsDealsHref('COMMISSION_PAID');
    case 'RETURNS_NOT_RECEIVED':
      return productsDealsHref('APPROVED');
    default:
      return path('/owner/health');
  }
}

/** The barter alerts are about products deals, so the link narrows to them and to their status. */
function productsDealsHref(status: string): string {
  return `/owner/deals?${new URLSearchParams({ kind: 'BARTER_PRODUCTS', status }).toString()}`;
}

/**
 * Where a row of "Owed to creators" on the Money tab goes (SPEC 12a). One deal opens its drawer.
 * Otherwise the Deals tab with the status those deals are in: the deal list cannot filter by money
 * stage, so a status can match a few more deals than the stage holds. Advance stages are normal
 * deals only (a barter deal has no advance), disputes go to Health. The deal type stays.
 */
export function owedStageHref(
  group: Pick<OwnerProgressGroup, 'key' | 'count' | 'deals'>,
  kind: OwnerKindFilter,
): string {
  const kept = new URLSearchParams();
  if (kind !== 'ALL') kept.set('kind', kind);
  const only = group.deals[0];
  if (group.count === 1 && only) return ownerDealHref(only.id, kept);
  const deals = (status: string, onlyNormal = false) => {
    const next = new URLSearchParams(kept);
    if (onlyNormal) next.set('kind', 'PAID');
    next.set('status', status);
    return `/owner/deals?${next.toString()}`;
  };
  switch (group.key) {
    case 'ADVANCE_DUE':
    case 'ADVANCE_RECORDED':
      return deals('COMMISSION_PAID', true);
    case 'ADVANCE_PAID':
      return deals('ADVANCE_PAID');
    case 'CONTENT':
      return deals('CONTENT_UPLOADED');
    case 'FINAL_DUE':
    case 'FINAL_RECORDED':
      return deals('APPROVED');
    case 'DISPUTED':
      return kept.size > 0 ? `/owner/health?${kept.toString()}` : '/owner/health';
  }
}
