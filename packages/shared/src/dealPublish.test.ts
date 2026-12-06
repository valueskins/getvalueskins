import { describe, expect, it } from 'vitest';
import { validateDealForPublish, type DealPublishFields } from './dealPublish.js';

// 2026-10-09 10:00 IST
const NOW = new Date('2026-10-09T04:30:00Z');

const READY: DealPublishFields = {
  title: '3 Instagram posts',
  description: 'Content type: 3 posts',
  budgetPaise: 10_000_00,
  applicationDeadline: '2026-10-12',
  contentUploadDeadline: '2026-10-20',
  dealDeadline: '2026-10-25',
};

function paths(deal: Partial<DealPublishFields>, now = NOW): string[] {
  return validateDealForPublish({ ...READY, ...deal }, now).map((i) => i.path);
}

describe('validateDealForPublish', () => {
  it('accepts a complete deal', () => {
    expect(validateDealForPublish(READY, NOW)).toEqual([]);
  });

  it('reports every missing field at once', () => {
    const issues = validateDealForPublish(
      {
        title: null,
        description: null,
        budgetPaise: null,
        applicationDeadline: null,
        contentUploadDeadline: null,
        dealDeadline: null,
      },
      NOW,
    );
    expect(issues.map((i) => i.path)).toEqual([
      'title',
      'description',
      'budgetRupees',
      'applicationDeadline',
      'contentUploadDeadline',
      'dealDeadline',
    ]);
  });

  it('treats blank title and description as missing', () => {
    expect(paths({ title: '   ', description: '' })).toEqual(['title', 'description']);
  });

  describe('budget', () => {
    it('accepts exactly the minimum, ₹2,000', () => {
      expect(paths({ budgetPaise: 2000_00 })).toEqual([]);
    });
    it('rejects one rupee under the minimum', () => {
      expect(paths({ budgetPaise: 1999_00 })).toEqual(['budgetRupees']);
    });
    it('uses the minimum it is given, as the web does from /api/config', () => {
      const issues = validateDealForPublish({ ...READY, budgetPaise: 5_000_00 }, NOW, 6_000_00);
      expect(issues).toEqual([
        { path: 'budgetRupees', message: 'The budget must be at least ₹6,000.00' },
      ]);
      expect(
        validateDealForPublish({ ...READY, budgetPaise: 1999_00 }, NOW).map((i) => i.message),
      ).toEqual(['The budget must be at least ₹2,000.00']);
    });
    it('rejects paise that are not whole rupees', () => {
      expect(paths({ budgetPaise: 10_000_50 })).toEqual(['budgetRupees']);
    });
  });

  describe('deadlines are in the future (end of day IST)', () => {
    it('allows today for the application deadline', () => {
      expect(paths({ applicationDeadline: '2026-10-09' })).toEqual([]);
    });
    it('rejects yesterday', () => {
      expect(paths({ applicationDeadline: '2026-10-08' })).toEqual(['applicationDeadline']);
    });
    it('rejects today once 23:59:59 IST has passed', () => {
      const after = new Date('2026-10-09T18:30:00Z');
      expect(paths({ applicationDeadline: '2026-10-09' }, after)).toEqual(['applicationDeadline']);
    });
    it('rejects a past content upload and deal deadline', () => {
      expect(
        paths({
          applicationDeadline: '2026-10-09',
          contentUploadDeadline: '2026-10-08',
          dealDeadline: '2026-10-08',
        }),
      ).toEqual(['contentUploadDeadline', 'dealDeadline']);
    });
  });

  describe('deadline order: application < content upload <= deal', () => {
    it('rejects an application deadline equal to the content upload deadline', () => {
      expect(paths({ applicationDeadline: '2026-10-20' })).toEqual(['contentUploadDeadline']);
    });
    it('rejects an application deadline after the content upload deadline', () => {
      expect(paths({ applicationDeadline: '2026-10-21' })).toEqual(['contentUploadDeadline']);
    });
    it('accepts content upload equal to the deal deadline', () => {
      expect(paths({ dealDeadline: '2026-10-20' })).toEqual([]);
    });
    it('rejects a deal deadline before the content upload deadline', () => {
      expect(paths({ dealDeadline: '2026-10-19' })).toEqual(['dealDeadline']);
    });
  });

  describe('messages name the fields the form shows', () => {
    const messageOf = (deal: Partial<DealPublishFields>, path: string, now = NOW) =>
      validateDealForPublish({ ...READY, ...deal }, now).find((i) => i.path === path)?.message;

    it('missing, invalid and past dates say Apply by, Content due and Deal ends', () => {
      expect(messageOf({ applicationDeadline: null }, 'applicationDeadline')).toBe(
        'Add a date for "Apply by"',
      );
      expect(messageOf({ contentUploadDeadline: null }, 'contentUploadDeadline')).toBe(
        'Add a date for "Content due"',
      );
      expect(messageOf({ dealDeadline: null }, 'dealDeadline')).toBe('Add a date for "Deal ends"');
      expect(messageOf({ dealDeadline: '2026-13-45' }, 'dealDeadline')).toBe(
        '"Deal ends" is not a valid date',
      );
      expect(messageOf({ applicationDeadline: '2026-10-08' }, 'applicationDeadline')).toBe(
        '"Apply by" must be in the future',
      );
    });

    it('the order messages use the same names', () => {
      expect(messageOf({ applicationDeadline: '2026-10-20' }, 'contentUploadDeadline')).toBe(
        '"Content due" must be after "Apply by"',
      );
      expect(messageOf({ dealDeadline: '2026-10-19' }, 'dealDeadline')).toBe(
        '"Deal ends" must be on or after "Content due"',
      );
    });

    it('never says "application deadline", "content upload deadline" or "deal deadline"', () => {
      const all = validateDealForPublish(
        {
          ...READY,
          applicationDeadline: '2026-10-20',
          contentUploadDeadline: null,
          dealDeadline: '2026-10-08',
        },
        NOW,
      )
        .map((i) => i.message)
        .join(' ');
      expect(all).not.toMatch(/application deadline|content upload deadline|deal deadline/i);
    });
  });
});

// ---- Barter deals (docs/BARTER_PLAN.md section 2) ----

const LOCATION: DealPublishFields = {
  ...READY,
  kind: 'BARTER_LOCATION',
  budgetPaise: null,
  moneyPaise: null,
};

const PRODUCTS: DealPublishFields = {
  title: 'Skincare kit',
  description: 'Products are sent to you',
  budgetPaise: null,
  applicationDeadline: '2026-10-12',
  contentUploadDeadline: null,
  dealDeadline: null,
  kind: 'BARTER_PRODUCTS',
  moneyPaise: null,
  products: [{ name: 'Face wash', quantity: 2 }],
  productValuePaise: 1_200_00,
  productDisposition: 'KEEP',
  courierPartner: 'Delhivery',
  shipWithinDays: 5,
  contentDueDays: 14,
};

function issuesOf(deal: DealPublishFields, now = NOW) {
  return validateDealForPublish(deal, now);
}
function pathsOf(deal: DealPublishFields, now = NOW): string[] {
  return issuesOf(deal, now).map((i) => i.path);
}

describe('a paid deal keeps every current rule', () => {
  it('is the same with kind PAID or no kind', () => {
    expect(pathsOf({ ...READY, kind: 'PAID', budgetPaise: 1_999_00 })).toEqual(['budgetRupees']);
    expect(pathsOf({ ...READY, budgetPaise: 1_999_00 })).toEqual(['budgetRupees']);
    expect(pathsOf({ ...READY, kind: 'PAID' })).toEqual([]);
  });

  it('still needs all three deadlines and the minimum budget', () => {
    expect(
      pathsOf({ ...READY, kind: 'PAID', dealDeadline: null, contentUploadDeadline: null }),
    ).toEqual(['contentUploadDeadline', 'dealDeadline']);
  });

  it('ignores barter fields', () => {
    expect(pathsOf({ ...READY, kind: 'PAID', products: [], courierPartner: null })).toEqual([]);
  });
});

describe('the guide tick (every deal)', () => {
  const MESSAGE = "Tick 'I have read the Guide for brands' to publish";

  it('refuses a deal whose guide is not ticked, paid or barter', () => {
    for (const deal of [READY, LOCATION, PRODUCTS]) {
      expect(issuesOf({ ...deal, guideAccepted: false }).at(-1)).toEqual({
        path: 'guideAccepted',
        message: MESSAGE,
      });
    }
  });

  it('accepts a ticked guide', () => {
    for (const deal of [READY, LOCATION, PRODUCTS]) {
      expect(issuesOf({ ...deal, guideAccepted: true })).toEqual([]);
    }
  });

  it('is not checked while the caller does not pass it', () => {
    expect(pathsOf(READY)).toEqual([]);
  });

  it('is reported with the other problems, last', () => {
    expect(pathsOf({ ...READY, title: null, guideAccepted: false })).toEqual([
      'title',
      'guideAccepted',
    ]);
  });
});

describe('barter at a location', () => {
  it('accepts a deal with no money and no budget', () => {
    expect(issuesOf(LOCATION)).toEqual([]);
  });

  it('never applies the minimum budget, whatever the stored budget is', () => {
    expect(pathsOf({ ...LOCATION, budgetPaise: 1_00 })).toEqual([]);
  });

  it('needs a title and a description', () => {
    expect(pathsOf({ ...LOCATION, title: null, description: ' ' })).toEqual([
      'title',
      'description',
    ]);
  });

  it('needs all three deadlines with the paid order rules', () => {
    expect(
      pathsOf({
        ...LOCATION,
        applicationDeadline: null,
        contentUploadDeadline: null,
        dealDeadline: null,
      }),
    ).toEqual(['applicationDeadline', 'contentUploadDeadline', 'dealDeadline']);
    expect(pathsOf({ ...LOCATION, contentUploadDeadline: '2026-10-12' })).toEqual([
      'contentUploadDeadline',
    ]);
    expect(pathsOf({ ...LOCATION, dealDeadline: '2026-10-19' })).toEqual(['dealDeadline']);
    expect(pathsOf({ ...LOCATION, applicationDeadline: '2026-10-08' })).toEqual([
      'applicationDeadline',
    ]);
  });

  it('accepts money of ₹1 and more, and treats 0 and null as no money', () => {
    for (const moneyPaise of [null, 0, 1_00, 500_00, 1_000_000_00]) {
      expect(pathsOf({ ...LOCATION, moneyPaise })).toEqual([]);
    }
    expect(pathsOf({ ...LOCATION, moneyPaise: undefined })).toEqual([]);
  });

  it('rejects money that is not whole rupees', () => {
    for (const moneyPaise of [1, 99, 150, 10_050, -100]) {
      expect(issuesOf({ ...LOCATION, moneyPaise })).toEqual([
        { path: 'moneyRupees', message: expect.stringMatching(/whole rupees|at least/) },
      ]);
    }
    expect(issuesOf({ ...LOCATION, moneyPaise: 150 })[0]?.message).toBe(
      'The money for the creator must be in whole rupees',
    );
  });

  it('rejects money below ₹1 that is a whole number of rupees (a negative amount)', () => {
    expect(issuesOf({ ...LOCATION, moneyPaise: -100 })[0]?.message).toBe(
      'The money for the creator must be at least ₹1.00',
    );
  });

  it('rejects money that is not a safe integer', () => {
    expect(pathsOf({ ...LOCATION, moneyPaise: Number.MAX_SAFE_INTEGER + 1 })).toEqual([
      'moneyRupees',
    ]);
  });

  it('ignores the products fields', () => {
    expect(
      pathsOf({ ...LOCATION, products: [], courierPartner: null, shipWithinDays: 99 }),
    ).toEqual([]);
  });
});

describe('barter with products shipped', () => {
  it('accepts a complete deal with no money, no content upload deadline and no deal deadline', () => {
    expect(issuesOf(PRODUCTS)).toEqual([]);
  });

  it('needs only the application deadline, and it must be in the future', () => {
    expect(pathsOf({ ...PRODUCTS, applicationDeadline: null })).toEqual(['applicationDeadline']);
    expect(pathsOf({ ...PRODUCTS, applicationDeadline: '2026-10-08' })).toEqual([
      'applicationDeadline',
    ]);
    expect(pathsOf({ ...PRODUCTS, applicationDeadline: '2026-10-09' })).toEqual([]);
  });

  it('ignores a content upload deadline and a deal deadline, even a past or out of order one', () => {
    expect(
      pathsOf({ ...PRODUCTS, contentUploadDeadline: '2020-01-01', dealDeadline: '2019-01-01' }),
    ).toEqual([]);
  });

  it('needs a title and a description', () => {
    expect(pathsOf({ ...PRODUCTS, title: '', description: null })).toEqual([
      'title',
      'description',
    ]);
  });

  it('reports every missing barter field at once', () => {
    expect(
      pathsOf({
        ...PRODUCTS,
        products: null,
        productValuePaise: null,
        productDisposition: null,
        courierPartner: null,
        shipWithinDays: null,
        contentDueDays: null,
      }),
    ).toEqual([
      'products',
      'productValueRupees',
      'productDisposition',
      'courierPartner',
      'shipWithinDays',
      'contentDueDays',
    ]);
  });

  describe('products', () => {
    const line = { name: 'Soap', quantity: 1 };

    it('needs 1 to 10 lines', () => {
      expect(pathsOf({ ...PRODUCTS, products: [] })).toEqual(['products']);
      expect(pathsOf({ ...PRODUCTS, products: Array.from({ length: 10 }, () => line) })).toEqual(
        [],
      );
      expect(issuesOf({ ...PRODUCTS, products: Array.from({ length: 11 }, () => line) })).toEqual([
        { path: 'products', message: 'Add at most 10 products' },
      ]);
    });

    it('needs a name of 2 to 100 characters, counted after trimming', () => {
      const at = (name: string) => pathsOf({ ...PRODUCTS, products: [{ name, quantity: 1 }] });
      expect(at('ab')).toEqual([]);
      expect(at('a'.repeat(100))).toEqual([]);
      expect(at('a')).toEqual(['products.0.name']);
      expect(at(' a ')).toEqual(['products.0.name']);
      expect(at('a'.repeat(101))).toEqual(['products.0.name']);
    });

    it('needs a whole quantity of 1 to 100', () => {
      const at = (quantity: number) =>
        pathsOf({ ...PRODUCTS, products: [{ name: 'Soap', quantity }] });
      expect(at(1)).toEqual([]);
      expect(at(100)).toEqual([]);
      expect(at(0)).toEqual(['products.0.quantity']);
      expect(at(101)).toEqual(['products.0.quantity']);
      expect(at(1.5)).toEqual(['products.0.quantity']);
    });

    it('names the line that is wrong', () => {
      const issues = issuesOf({
        ...PRODUCTS,
        products: [line, { name: 'x', quantity: 0 }],
      });
      expect(issues).toEqual([
        {
          path: 'products.1.name',
          message: 'Product 2: the name must be 2 to 100 characters',
        },
        {
          path: 'products.1.quantity',
          message: 'Product 2: the quantity must be a whole number from 1 to 100',
        },
      ]);
    });
  });

  describe('total retail price', () => {
    it('needs at least ₹1 in whole rupees', () => {
      expect(pathsOf({ ...PRODUCTS, productValuePaise: 1_00 })).toEqual([]);
      expect(issuesOf({ ...PRODUCTS, productValuePaise: 0 })).toEqual([
        {
          path: 'productValueRupees',
          message: 'The total retail price must be at least ₹1.00',
        },
      ]);
      expect(issuesOf({ ...PRODUCTS, productValuePaise: 150 })[0]?.message).toBe(
        'The total retail price must be in whole rupees',
      );
    });

    it('is never money: it does not need or change the money rules', () => {
      expect(pathsOf({ ...PRODUCTS, moneyPaise: null, productValuePaise: 5_000_00 })).toEqual([]);
    });
  });

  it('needs keep or return', () => {
    expect(pathsOf({ ...PRODUCTS, productDisposition: 'RETURN' })).toEqual([]);
    expect(pathsOf({ ...PRODUCTS, productDisposition: null })).toEqual(['productDisposition']);
  });

  it('needs a courier partner of 2 to 60 characters, counted after trimming', () => {
    const at = (courierPartner: string | null) => pathsOf({ ...PRODUCTS, courierPartner });
    expect(at('DT')).toEqual([]);
    expect(at('a'.repeat(60))).toEqual([]);
    expect(at(null)).toEqual(['courierPartner']);
    expect(at('   ')).toEqual(['courierPartner']);
    expect(at('D')).toEqual(['courierPartner']);
    expect(at('a'.repeat(61))).toEqual(['courierPartner']);
  });

  it('needs "Ship within" of 1 to 15 whole days', () => {
    const at = (shipWithinDays: number) => pathsOf({ ...PRODUCTS, shipWithinDays });
    expect(at(1)).toEqual([]);
    expect(at(15)).toEqual([]);
    expect(at(0)).toEqual(['shipWithinDays']);
    expect(at(16)).toEqual(['shipWithinDays']);
    expect(at(2.5)).toEqual(['shipWithinDays']);
  });

  it('needs "Content due" of 1 to 30 whole days', () => {
    const at = (contentDueDays: number) => pathsOf({ ...PRODUCTS, contentDueDays });
    expect(at(1)).toEqual([]);
    expect(at(30)).toEqual([]);
    expect(at(0)).toEqual(['contentDueDays']);
    expect(at(31)).toEqual(['contentDueDays']);
    expect(at(7.5)).toEqual(['contentDueDays']);
  });

  it('accepts money of ₹1 and more with the same rules as at a location', () => {
    expect(pathsOf({ ...PRODUCTS, moneyPaise: 1_00 })).toEqual([]);
    expect(pathsOf({ ...PRODUCTS, moneyPaise: 1_050 })).toEqual(['moneyRupees']);
  });

  it('ignores a stored budget', () => {
    expect(pathsOf({ ...PRODUCTS, budgetPaise: 5 })).toEqual([]);
  });
});

describe('barter messages', () => {
  it('use the names the form shows and never repeat what was typed', () => {
    const issues = issuesOf({
      ...PRODUCTS,
      products: [{ name: 'SECRETNAME'.repeat(11), quantity: 1 }],
      courierPartner: 'x',
    });
    for (const issue of issues) {
      expect(issue.message).not.toMatch(/SECRET|application deadline|content upload deadline/i);
    }
    expect(issues).toHaveLength(2);
  });

  it('has no em or en dashes', () => {
    const issues = issuesOf({
      ...PRODUCTS,
      products: [],
      productValuePaise: 0,
      productDisposition: null,
      courierPartner: null,
      shipWithinDays: 0,
      contentDueDays: 0,
      moneyPaise: 5,
      guideAccepted: false,
    });
    expect(issues.length).toBeGreaterThan(6);
    for (const issue of issues) expect(issue.message).not.toMatch(/[–—]/);
  });
});
