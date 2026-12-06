import { describe, expect, it } from 'vitest';
import {
  BARTER_DEAL_LABEL,
  BARTER_LOCATION_DESCRIPTION_TEMPLATE,
  BARTER_LOCATION_LABEL,
  BARTER_PRODUCTS_DESCRIPTION_TEMPLATE,
  BARTER_PRODUCTS_LABEL,
  DEAL_KIND_LABELS,
  GUIDE_FOR_BRANDS,
  GUIDE_NOT_TICKED_MESSAGE,
  GUIDE_TICK_LABEL,
  KEEP_PRODUCTS_LABEL,
  NORMAL_DEAL_LABEL,
  PRODUCT_DISPOSITION_LABELS,
  RETURN_PRODUCTS_LABEL,
  SHIPPING_ADDRESS_CONSENT_TEXT,
  SUPPORT_EMAIL_PLACEHOLDER,
  CONTINUE_WITH_INSTAGRAM,
  SIGN_IN_WITH_EMAIL,
  payAdvanceLabel,
  DEAL_DESCRIPTION_TEMPLATE,
  payFeeLabel,
  payFinalLabel,
  feeCapturedDealChangedMessage,
} from './copy.js';

describe('payment CTA labels', () => {
  it('matches SPEC 5.5 exactly for the ₹10,000 worked example', () => {
    expect(payFeeLabel(88_500)).toBe('Pay ValueSkins fee: ₹885.00');
    expect(payAdvanceLabel(273_450)).toBe('Pay advance: ₹2,734.50');
    expect(payFinalLabel(638_050)).toBe('Pay final: ₹6,380.50');
  });
});

describe('the fee captured after the deal changed', () => {
  it('says the payment went through and will be refunded, with the amount', () => {
    expect(feeCapturedDealChangedMessage(88_500)).toBe(
      'Your payment of ₹885.00 went through, but the deal had already changed. We will refund it.',
    );
  });
});

describe('the two checks on a captured fee', () => {
  it('has plain alert subjects and activity texts with no amount or identifier', async () => {
    const copy = await import('./copy.js');
    expect(copy.EXTRA_PAYMENT_ON_PAID_ORDER_ALERT).toBe(
      'A second payment was captured on a paid fee order, refund by hand',
    );
    expect(copy.PAYMENT_AMOUNT_MISMATCH_ALERT).toBe('Payment amount mismatch');
    expect(copy.EXTRA_PAYMENT_ACTIVITY).toBe(
      'A second payment was received for the fee. ValueSkins will refund it.',
    );
    expect(copy.FEE_AMOUNT_MISMATCH_ACTIVITY).toBe(
      'A fee payment did not match the order and was not accepted. ValueSkins has been told.',
    );
    for (const text of [copy.EXTRA_PAYMENT_ACTIVITY, copy.FEE_AMOUNT_MISMATCH_ACTIVITY]) {
      expect(text).not.toMatch(/₹|paise|pay_|order_|INR/);
    }
  });
});

describe('sign-in labels', () => {
  it('has the two homepage sign-in labels', () => {
    expect(CONTINUE_WITH_INSTAGRAM).toBe('Continue with Instagram');
    expect(SIGN_IN_WITH_EMAIL).toBe('Sign in with email');
  });
});

describe('the deal description template', () => {
  it('follows the copy rules: money as rupees, dates as "1 to 3 Oct"', () => {
    expect(DEAL_DESCRIPTION_TEMPLATE).toContain('Travel allowance: ₹2,000.00');
    expect(DEAL_DESCRIPTION_TEMPLATE).toContain('Shooting 1 to 3 Oct, posting 5 to 7 Oct');
    expect(DEAL_DESCRIPTION_TEMPLATE).not.toMatch(/\bINR\b|Oct \d+-\d+/);
  });

  it('has the nine SPEC 9 headings and the notes line', () => {
    const lines = DEAL_DESCRIPTION_TEMPLATE.split('\n');
    expect(lines.slice(0, 9).map((l) => l.split(':')[0])).toEqual([
      'Content type',
      'Shooting',
      'Travel',
      'Timeline',
      'Approval',
      'Rights',
      'Deliverables',
      'Restrictions',
      'Delivery',
    ]);
    expect(lines.at(-1)).toBe('Additional notes:');
  });
});

describe('copy rules (CLAUDE.md section 12) for the strings in copy.ts', () => {
  it('has no em or en dashes, emojis or banned words in any string', async () => {
    const copy = await import('./copy.js');
    const strings = Object.values(copy).filter((v): v is string => typeof v === 'string');
    expect(strings.length).toBeGreaterThan(30);
    for (const text of strings) {
      expect(text).not.toMatch(/[\u2013\u2014]/);
      expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(text).not.toMatch(
        /\b(unlock|seamless|seamlessly|powered by|effortless|supercharge|elevate)\b/i,
      );
    }
  });
});

const BANNED = /\b(unlock|seamless|seamlessly|powered by|effortless|supercharge|elevate)\b/i;

function expectCopyRules(text: string): void {
  expect(text).not.toMatch(/[\u2013\u2014]/);
  expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
  expect(text).not.toMatch(BANNED);
}

describe('the Guide for brands (docs/BARTER_PLAN.md section 9)', () => {
  it('has the title and four lettered parts, in order', () => {
    expect(GUIDE_FOR_BRANDS.title).toBe('Guide for brands');
    expect(GUIDE_FOR_BRANDS.sections.map((s) => [s.letter, s.heading])).toEqual([
      ['A', 'The amount you post is final.'],
      ['B', 'Write everything in the description.'],
      ['C', "The creator's address."],
      ['D', 'Shipping delays and disputes.'],
    ]);
  });

  it('has the exact text of the plan', () => {
    const text = [
      GUIDE_FOR_BRANDS.title,
      '',
      ...GUIDE_FOR_BRANDS.sections.flatMap((s) => [
        `${s.letter}. ${s.heading}`,
        ...s.paragraphs,
        '',
      ]),
    ].join('\n');
    expect(text).toBe(`Guide for brands

A. The amount you post is final.
The amount you post is the final amount for the deal. It must include everything: media rights if you want them, shipping, travel, any equipment the creator needs at the location, and anything else the deal needs. Work out what everything will cost and budget for it. ValueSkins does not allow the amount to change after the deal is posted, and we do not handle any separate money.
Example: for a ₹10,000.00 deal where you expect the creator to need about ₹2,000.00 for travel, post ₹12,000.00 and write in the description that a travel allowance of ₹2,000.00 is included.

B. Write everything in the description.
When you post a deal, write everything that matters for it in the description, truthfully. For example: the time and the location, and if products are sent to the creator's home, how they are sent and which courier partner you use. This keeps the terms clear for both sides.

C. The creator's address.
On a barter deal where products are shipped, the creator gives you their address and phone number after you pay the ValueSkins fee. Use them only to ship the products for this deal, and to book a pickup if the products must be returned. ValueSkins does not keep them: they are deleted when the deal ends.

D. Shipping delays and disputes.
On a barter deal, expect that products can be delayed or lost in transit, and do not expect unreasonable submission deadlines. The creator's content deadline starts only when they mark the products received. A ValueSkins representative is the point of contact for disputes. Either party can raise a dispute from the deal page, or contact us at {supportEmail} or +91 88056 95324.
`);
  });

  it('keeps {supportEmail} as a placeholder and holds no email address', () => {
    expect(SUPPORT_EMAIL_PLACEHOLDER).toBe('{supportEmail}');
    const all = JSON.stringify(GUIDE_FOR_BRANDS);
    expect(all).toContain('{supportEmail}');
    expect(all).not.toMatch(/@|valueskins\.com|gmail/i);
  });

  it('keeps the money examples in the ₹10,000.00 form', () => {
    expect(GUIDE_FOR_BRANDS.sections[0]?.paragraphs[1]).toContain('₹12,000.00');
  });

  it('follows the copy rules', () => {
    for (const section of GUIDE_FOR_BRANDS.sections) {
      expectCopyRules(section.heading);
      for (const paragraph of section.paragraphs) expectCopyRules(paragraph);
    }
  });
});

describe('the tick and the address consent', () => {
  it('has the tick label and the refusal reason from the plan', () => {
    expect(GUIDE_TICK_LABEL).toBe('I have read the Guide for brands');
    expect(GUIDE_NOT_TICKED_MESSAGE).toBe("Tick 'I have read the Guide for brands' to publish");
  });

  it('has the consent text from plan section 4', () => {
    expect(SHIPPING_ADDRESS_CONSENT_TEXT).toBe(
      'I agree my address and phone number are shown to the brand on this deal so it can ship the products. ValueSkins deletes them when the deal ends.',
    );
    expectCopyRules(SHIPPING_ADDRESS_CONSENT_TEXT);
  });
});

describe('the barter labels', () => {
  it('has the six labels', () => {
    expect([
      NORMAL_DEAL_LABEL,
      BARTER_DEAL_LABEL,
      BARTER_LOCATION_LABEL,
      BARTER_PRODUCTS_LABEL,
      KEEP_PRODUCTS_LABEL,
      RETURN_PRODUCTS_LABEL,
    ]).toEqual([
      'Normal deal',
      'Barter deal',
      'At a location',
      'Products shipped',
      'Keep the products',
      'Return the products',
    ]);
  });

  it('labels every deal kind and every disposition', () => {
    expect(DEAL_KIND_LABELS).toEqual({
      PAID: 'Normal deal',
      BARTER_LOCATION: 'At a location',
      BARTER_PRODUCTS: 'Products shipped',
    });
    expect(PRODUCT_DISPOSITION_LABELS).toEqual({
      KEEP: 'Keep the products',
      RETURN: 'Return the products',
    });
  });
});

describe('the barter description templates (SPEC 9)', () => {
  const headings = (template: string) =>
    template
      .split('\n')
      .slice(0, -2)
      .map((line) => line.split(':')[0]);

  it('has the location headings and the notes line', () => {
    expect(headings(BARTER_LOCATION_DESCRIPTION_TEMPLATE)).toEqual([
      'Content type',
      'Place',
      'Date and time',
      'What the brand provides',
      'Money',
      'Timeline',
      'Approval',
      'Rights',
      'Restrictions',
      'Delivery',
    ]);
    expect(BARTER_LOCATION_DESCRIPTION_TEMPLATE.split('\n').at(-1)).toBe('Additional notes:');
  });

  it('has the products headings and the notes line', () => {
    expect(headings(BARTER_PRODUCTS_DESCRIPTION_TEMPLATE)).toEqual([
      'Content type',
      'What is sent',
      'How it is packed',
      'What to show',
      'Courier partner',
      'Keep or return',
      'Money',
      'Timeline',
      'Approval',
      'Rights',
      'Restrictions',
      'Delivery',
    ]);
    expect(BARTER_PRODUCTS_DESCRIPTION_TEMPLATE.split('\n').at(-1)).toBe('Additional notes:');
  });

  it('follows the copy rules: money as rupees, dates as "14 to 16 Oct", no address in them', () => {
    for (const template of [
      BARTER_LOCATION_DESCRIPTION_TEMPLATE,
      BARTER_PRODUCTS_DESCRIPTION_TEMPLATE,
    ]) {
      expectCopyRules(template);
      expect(template).toContain('₹');
      expect(template).not.toMatch(/\bINR\b|Oct \d+-\d+|@/);
    }
    expect(BARTER_LOCATION_DESCRIPTION_TEMPLATE).toContain('Posting 14 to 16 Oct');
    expect(BARTER_LOCATION_DESCRIPTION_TEMPLATE).toContain('₹1,000.00');
    expect(BARTER_PRODUCTS_DESCRIPTION_TEMPLATE).toContain('₹500.00');
  });
});
