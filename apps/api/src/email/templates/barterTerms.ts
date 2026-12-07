import {
  BARTER_DEAL_LABEL,
  DEAL_KIND_LABELS,
  formatInr,
  PRODUCT_DISPOSITION_LABELS,
  type DealKind,
  type ProductDisposition,
} from '@valueskins/shared';
import { escapeHtml } from './layout.js';

/** What emails 1 to 3 say about a barter deal: only terms every creator can already see. */
export interface BarterTerms {
  kind: Exclude<DealKind, 'PAID'>;
  moneyPaise: number;
  products: { name: string; quantity: number }[];
  productValuePaise: number | null;
  productDisposition: ProductDisposition | null;
  courierPartner: string | null;
  shipWithinDays: number | null;
  contentDueDays: number | null;
}

const days = (count: number) => (count === 1 ? '1 day' : `${count} days`);

function termLines(terms: BarterTerms): string[] {
  const lines = [
    `${BARTER_DEAL_LABEL}: ${DEAL_KIND_LABELS[terms.kind]}`,
    terms.moneyPaise > 0
      ? `Money for the creator: ${formatInr(terms.moneyPaise)}, paid by UPI after approval`
      : 'Money for the creator: none',
  ];
  if (terms.kind !== 'BARTER_PRODUCTS') return lines;

  const products = terms.products.map((line) => `${line.name} x ${line.quantity}`).join(', ');
  if (products) lines.push(`Products: ${products}`);
  if (terms.productValuePaise !== null) {
    lines.push(`Total retail price: ${formatInr(terms.productValuePaise)}`);
  }
  if (terms.productDisposition) {
    lines.push(`Keep or return: ${PRODUCT_DISPOSITION_LABELS[terms.productDisposition]}`);
  }
  if (terms.courierPartner) lines.push(`Courier partner: ${terms.courierPartner}`);
  if (terms.shipWithinDays !== null) lines.push(`Ship within: ${days(terms.shipWithinDays)}`);
  if (terms.contentDueDays !== null) {
    lines.push(`Content due: ${days(terms.contentDueDays)} after the products are received`);
  }
  return lines;
}

/** The terms to append to an email. Empty for a paid deal. */
export function barterTermsBlock(terms: BarterTerms | null | undefined): {
  text: string;
  html: string;
} {
  if (!terms) return { text: '', html: '' };
  const lines = termLines(terms);
  return {
    text: `\n\n${lines.join('\n')}`,
    html: `<p>${lines.map(escapeHtml).join('<br>')}</p>`,
  };
}
