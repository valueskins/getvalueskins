import { describe, expect, it } from 'vitest';
import {
  dealBarterDraftFieldsSchema,
  shipmentNotReceivedSchema,
  shipmentRecordSchema,
  shippingAddressInputSchema,
} from './barter.js';
import { dealCreateSchema } from './deal.js';

describe('dealBarterDraftFieldsSchema', () => {
  it('takes an empty draft and every field at once', () => {
    expect(dealBarterDraftFieldsSchema.parse({})).toEqual({});
    const full = {
      kind: 'BARTER_PRODUCTS',
      moneyRupees: 500,
      products: [{ name: 'Face wash', quantity: 2 }],
      productValueRupees: 1200,
      productDisposition: 'RETURN',
      courierPartner: 'Delhivery',
      shipWithinDays: 5,
      contentDueDays: 14,
    };
    expect(dealBarterDraftFieldsSchema.parse(full)).toEqual(full);
  });

  it('lets null clear a field, as the paid draft does', () => {
    const cleared = {
      moneyRupees: null,
      products: null,
      productValueRupees: null,
      productDisposition: null,
      courierPartner: null,
      shipWithinDays: null,
      contentDueDays: null,
    };
    expect(dealBarterDraftFieldsSchema.parse(cleared)).toEqual(cleared);
  });

  it('rejects unknown fields, also inside a product line', () => {
    expect(dealBarterDraftFieldsSchema.safeParse({ colour: 'red' }).success).toBe(false);
    expect(
      dealBarterDraftFieldsSchema.safeParse({ products: [{ name: 'Soap', quantity: 1, mrp: 5 }] })
        .success,
    ).toBe(false);
  });

  it('keeps the upper bounds', () => {
    const ok = (value: object) => dealBarterDraftFieldsSchema.safeParse(value).success;
    expect(ok({ products: Array.from({ length: 10 }, () => ({ name: 'A', quantity: 1 })) })).toBe(
      true,
    );
    expect(ok({ products: Array.from({ length: 11 }, () => ({ name: 'A', quantity: 1 })) })).toBe(
      false,
    );
    expect(ok({ products: [{ name: 'a'.repeat(101), quantity: 1 }] })).toBe(false);
    expect(ok({ products: [{ name: 'Soap', quantity: 101 }] })).toBe(false);
    expect(ok({ courierPartner: 'a'.repeat(61) })).toBe(false);
    expect(ok({ shipWithinDays: 16 })).toBe(false);
    expect(ok({ contentDueDays: 31 })).toBe(false);
  });

  it('keeps the lower bounds as loose as a paid draft: a short name or an empty list is fine', () => {
    const ok = (value: object) => dealBarterDraftFieldsSchema.safeParse(value).success;
    expect(ok({ products: [] })).toBe(true);
    expect(ok({ products: [{ name: 'A', quantity: 1 }] })).toBe(true);
    expect(ok({ courierPartner: 'D' })).toBe(true);
  });

  it('refuses a kind that is not a deal kind, fractions, zero and negatives', () => {
    const ok = (value: object) => dealBarterDraftFieldsSchema.safeParse(value).success;
    expect(ok({ kind: 'BARTER' })).toBe(false);
    expect(ok({ moneyRupees: 1.5 })).toBe(false);
    expect(ok({ moneyRupees: 0 })).toBe(false);
    expect(ok({ productValueRupees: -1 })).toBe(false);
    expect(ok({ productDisposition: 'GIVE' })).toBe(false);
  });

  it('is part of the draft create and update schemas', () => {
    expect(dealCreateSchema.safeParse({ kind: 'BARTER_LOCATION', moneyRupees: 5 }).success).toBe(
      true,
    );
    expect(dealCreateSchema.safeParse({ colour: 'red' }).success).toBe(false);
  });
});

const validAddress = {
  recipientName: 'Priya Sharma',
  addressLine1: '12 MG Road',
  city: 'Pune',
  state: 'Maharashtra',
  pinCode: '411001',
  mobile: '9876543210',
  consent: true,
};

describe('shippingAddressInputSchema', () => {
  it('takes a complete address and leaves address line 2 absent', () => {
    expect(shippingAddressInputSchema.parse(validAddress)).toEqual({
      ...validAddress,
      addressLine2: undefined,
    });
  });

  it('trims every value and keeps a given address line 2', () => {
    expect(
      shippingAddressInputSchema.parse({
        ...validAddress,
        recipientName: '  Priya Sharma ',
        addressLine2: ' Flat 4 ',
        city: ' Pune ',
        pinCode: ' 411001 ',
      }),
    ).toMatchObject({
      recipientName: 'Priya Sharma',
      addressLine2: 'Flat 4',
      city: 'Pune',
      pinCode: '411001',
    });
  });

  it('turns an empty address line 2 into nothing', () => {
    expect(
      shippingAddressInputSchema.parse({ ...validAddress, addressLine2: '  ' }).addressLine2,
    ).toBeUndefined();
  });

  it('removes a leading +91 or 0 from the mobile number', () => {
    for (const mobile of ['+91 98765 43210', '09876543210', '9876543210']) {
      expect(shippingAddressInputSchema.parse({ ...validAddress, mobile }).mobile).toBe(
        '9876543210',
      );
    }
  });

  const refused: Array<[string, object]> = [
    ['a name with a digit', { recipientName: 'Priya 2' }],
    ['a name of 1 letter', { recipientName: 'P' }],
    ['a name of 81 characters', { recipientName: 'a'.repeat(81) }],
    ['address line 1 of 4 characters', { addressLine1: '12 M' }],
    ['address line 1 of 121 characters', { addressLine1: 'a'.repeat(121) }],
    ['address line 2 of 121 characters', { addressLine2: 'a'.repeat(121) }],
    ['a city of 1 character', { city: 'P' }],
    ['a city of 61 characters', { city: 'a'.repeat(61) }],
    ['a state that is not on the list', { state: 'Atlantis' }],
    ['a PIN code starting 0', { pinCode: '011001' }],
    ['a PIN code of 5 digits', { pinCode: '41100' }],
    ['a mobile starting 5', { mobile: '5876543210' }],
    ['a mobile of 9 digits', { mobile: '987654321' }],
    ['consent false', { consent: false }],
    ['an unknown field', { country: 'India' }],
  ];
  it.each(refused)('refuses %s', (_label, change) => {
    expect(shippingAddressInputSchema.safeParse({ ...validAddress, ...change }).success).toBe(
      false,
    );
  });

  it('refuses a missing consent', () => {
    const withoutConsent: Record<string, unknown> = { ...validAddress };
    delete withoutConsent.consent;
    expect(shippingAddressInputSchema.safeParse(withoutConsent).success).toBe(false);
  });

  it('accepts the length limits exactly', () => {
    expect(
      shippingAddressInputSchema.safeParse({
        ...validAddress,
        recipientName: 'a'.repeat(80),
        addressLine1: 'a'.repeat(120),
        addressLine2: 'a'.repeat(120),
        city: 'a'.repeat(60),
      }).success,
    ).toBe(true);
    expect(
      shippingAddressInputSchema.safeParse({
        ...validAddress,
        recipientName: 'Jo',
        addressLine1: '12 MG',
        city: 'Pu',
      }).success,
    ).toBe(true);
  });

  it('never repeats what was typed in its messages', () => {
    const typed = {
      recipientName: 'SECRETNAME9',
      addressLine1: 'x',
      city: 'y',
      state: 'SECRETSTATE',
      pinCode: 'SECRETPIN',
      mobile: 'SECRETMOBILE',
      consent: 'SECRETCONSENT',
    };
    const result = shippingAddressInputSchema.safeParse(typed);
    expect(result.success).toBe(false);
    const text = JSON.stringify(result.error?.issues);
    expect(text).not.toMatch(/SECRET/);
    expect(result.error?.issues.length).toBeGreaterThanOrEqual(7);
  });
});

describe('shipmentRecordSchema', () => {
  it('takes a courier name and a tracking ID, trimmed', () => {
    expect(
      shipmentRecordSchema.parse({ courierName: ' Delhivery ', trackingId: ' AB-123/45 ' }),
    ).toEqual({ courierName: 'Delhivery', trackingId: 'AB-123/45' });
  });

  it.each([
    [{ courierName: 'D', trackingId: 'AB123' }],
    [{ courierName: 'a'.repeat(61), trackingId: 'AB123' }],
    [{ courierName: 'Delhivery', trackingId: 'AB1' }],
    [{ courierName: 'Delhivery', trackingId: 'a'.repeat(41) }],
    [{ courierName: 'Delhivery', trackingId: 'AB 123' }],
    [{ courierName: 'Delhivery', trackingId: 'AB_123' }],
    [{ courierName: 'Delhivery' }],
    [{ trackingId: 'AB123' }],
    [{ courierName: 'Delhivery', trackingId: 'AB123', note: 'x' }],
  ])('refuses %j', (value) => {
    expect(shipmentRecordSchema.safeParse(value).success).toBe(false);
  });

  it('accepts 4 and 40 characters for the tracking ID', () => {
    for (const length of [4, 40]) {
      expect(
        shipmentRecordSchema.safeParse({ courierName: 'DTDC', trackingId: 'a'.repeat(length) })
          .success,
      ).toBe(true);
    }
  });
});

describe('shipmentNotReceivedSchema', () => {
  it('takes a reason of 1 to 500 characters, trimmed', () => {
    expect(shipmentNotReceivedSchema.parse({ reason: ' Did not arrive ' })).toEqual({
      reason: 'Did not arrive',
    });
    expect(shipmentNotReceivedSchema.safeParse({ reason: 'a'.repeat(500) }).success).toBe(true);
  });

  it.each([
    [{ reason: '' }],
    [{ reason: '   ' }],
    [{ reason: 'a'.repeat(501) }],
    [{}],
    [{ reason: 'x', y: 1 }],
  ])('refuses %j', (value) => {
    expect(shipmentNotReceivedSchema.safeParse(value).success).toBe(false);
  });
});
