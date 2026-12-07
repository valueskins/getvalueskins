import type { BarterTerms } from '../email/templates/barterTerms.js';
import type { ProductLine } from './products.js';
import type { Deal } from './stateMachine.js';

/** The barter terms of a deal for its emails, or null for a paid deal. */
export function barterTermsFor(deal: Deal, products: ProductLine[]): BarterTerms | null {
  if (deal.kind === 'PAID') return null;
  return {
    kind: deal.kind,
    moneyPaise: deal.creatorAmountPaise ?? 0,
    products,
    productValuePaise: deal.productValuePaise,
    productDisposition: deal.productDisposition,
    courierPartner: deal.courierPartner,
    shipWithinDays: deal.shipWithinDays,
    contentDueDays: deal.contentDueDays,
  };
}
