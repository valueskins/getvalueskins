import { describe, expect, it } from 'vitest';
import type { BarterTerms } from '../../src/email/templates/barterTerms.js';
import { templateRegistry } from '../../src/email/templates/index.js';

const products: BarterTerms = {
  kind: 'BARTER_PRODUCTS',
  moneyPaise: 500_00,
  products: [{ name: 'Face <wash>', quantity: 2 }],
  productValuePaise: 1500_00,
  productDisposition: 'RETURN',
  courierPartner: 'Blue & Dart',
  shipWithinDays: 1,
  contentDueDays: 14,
};
const location: BarterTerms = {
  kind: 'BARTER_LOCATION',
  moneyPaise: 0,
  products: [],
  productValuePaise: null,
  productDisposition: null,
  courierPartner: null,
  shipWithinDays: null,
  contentDueDays: null,
};

const deal = { dealShortId: 'T0000001', dealTitle: 'Reel' };
const emails = (barter: BarterTerms | null) => [
  templateRegistry.DEAL_PUBLISHED({ ...deal, applicationDeadline: '2026-10-12', barter }),
  templateRegistry.NEW_APPLICATION({ ...deal, creatorUsername: 'creator', barter }),
  templateRegistry.YOU_WERE_SELECTED({ ...deal, brandName: 'brand', barter }),
];

describe('barter terms in emails 1 to 3', () => {
  it('lists the products deal terms and escapes what the brand typed', () => {
    for (const email of emails(products)) {
      expect(email.text).toContain('Barter deal: Products shipped');
      expect(email.text).toContain('Money for the creator: ₹500.00, paid by UPI after approval');
      expect(email.text).toContain('Products: Face <wash> x 2');
      expect(email.text).toContain('Total retail price: ₹1,500.00');
      expect(email.text).toContain('Keep or return: Return the products');
      expect(email.text).toContain('Ship within: 1 day\n');
      expect(email.text).toContain('Content due: 14 days after the products are received');
      expect(email.html).toContain('Face &lt;wash&gt; x 2');
      expect(email.html).toContain('Courier partner: Blue &amp; Dart');
      expect(email.html).not.toContain('<wash>');
    }
  });

  it('says there is no money on a location deal without it', () => {
    for (const email of emails(location)) {
      expect(email.text).toContain('Barter deal: At a location');
      expect(email.text).toContain('Money for the creator: none');
      expect(email.text).not.toContain('Courier');
    }
  });

  it('adds nothing to a paid deal', () => {
    for (const email of emails(null)) {
      expect(email.text).not.toContain('Barter');
      expect(email.html).not.toContain('Barter');
    }
  });
});
