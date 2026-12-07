import type { DealPublishFields } from '@valueskins/shared';
import type { ProductLine } from './products.js';
import type { Deal } from './stateMachine.js';

/**
 * A stored draft as the shared publish rules read it. A barter draft keeps the money for the creator in
 * creator_amount_paise. `guideAccepted` is left out when the deal is only being read: the tick comes
 * with the publish request.
 */
export function publishFields(
  deal: Deal,
  products: readonly ProductLine[],
  guideAccepted?: boolean,
): DealPublishFields {
  return {
    title: deal.title,
    description: deal.description,
    budgetPaise: deal.budgetPaise,
    applicationDeadline: deal.applicationDeadline,
    contentUploadDeadline: deal.contentUploadDeadline,
    dealDeadline: deal.dealDeadline,
    kind: deal.kind,
    moneyPaise: deal.kind === 'PAID' ? null : deal.creatorAmountPaise,
    products,
    productValuePaise: deal.productValuePaise,
    productDisposition: deal.productDisposition,
    courierPartner: deal.courierPartner,
    shipWithinDays: deal.shipWithinDays,
    contentDueDays: deal.contentDueDays,
    guideAccepted,
  };
}
