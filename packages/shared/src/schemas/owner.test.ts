import { describe, expect, it } from 'vitest';
import {
  OWNER_KIND_FILTERS,
  ownerDealListQuerySchema,
  ownerKindOf,
  ownerLoginCodeSchema,
  ownerLoginVerifySchema,
  ownerSummaryQuerySchema,
} from './owner.js';

describe('ownerLoginCodeSchema', () => {
  it('accepts an address and trims surrounding spaces', () => {
    expect(ownerLoginCodeSchema.parse({ email: '  owner@example.test ' }).email).toBe(
      'owner@example.test',
    );
  });

  it('rejects a missing or malformed address, and unknown fields', () => {
    expect(ownerLoginCodeSchema.safeParse({}).success).toBe(false);
    expect(ownerLoginCodeSchema.safeParse({ email: 'not an address' }).success).toBe(false);
    expect(
      ownerLoginCodeSchema.safeParse({ email: 'owner@example.test', role: 'OWNER' }).success,
    ).toBe(false);
  });
});

describe('ownerLoginVerifySchema', () => {
  it('accepts an address and a 6-digit code', () => {
    expect(
      ownerLoginVerifySchema.safeParse({ email: 'owner@example.test', code: '012345' }).success,
    ).toBe(true);
  });

  it('rejects a code that is not exactly 6 digits', () => {
    for (const code of ['12345', '1234567', 'abcdef', ' 123456']) {
      expect(ownerLoginVerifySchema.safeParse({ email: 'owner@example.test', code }).success).toBe(
        false,
      );
    }
  });
});

describe('ownerSummaryQuerySchema', () => {
  it('accepts both dates, or neither', () => {
    expect(ownerSummaryQuerySchema.safeParse({}).success).toBe(true);
    expect(
      ownerSummaryQuerySchema.safeParse({ from: '2026-11-01', to: '2026-11-30' }).success,
    ).toBe(true);
    expect(
      ownerSummaryQuerySchema.safeParse({ from: '2026-11-01', to: '2026-11-01' }).success,
    ).toBe(true);
  });

  it('refuses one date alone, a start after the end, impossible dates and unknown fields', () => {
    for (const query of [
      { from: '2026-11-01' },
      { to: '2026-11-30' },
      { from: '2026-12-01', to: '2026-11-30' },
      { from: '2026-02-01', to: '2026-02-31' },
      { from: '2026-13-01', to: '2026-13-02' },
      { from: '1 Nov 2026', to: '2026-11-30' },
      { from: '2026-11-01', to: '2026-11-30', range: 'all' },
    ]) {
      expect(ownerSummaryQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});

describe('ownerDealListQuerySchema', () => {
  it('takes no filter at all, or every filter together', () => {
    expect(ownerDealListQuerySchema.parse({})).toEqual({});
    expect(
      ownerDealListQuerySchema.parse({
        from: '2026-10-01',
        to: '2026-10-31',
        status: 'OPEN',
        q: 'testbrand',
        cursor: 'abc',
        showHidden: 'true',
      }),
    ).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
      status: 'OPEN',
      q: 'testbrand',
      cursor: 'abc',
      showHidden: 'true',
    });
  });

  it('trims the search and drops a leading @', () => {
    expect(ownerDealListQuerySchema.parse({ q: '  @testbrand ' }).q).toBe('testbrand');
  });

  it('refuses a bad filter', () => {
    for (const query of [
      { status: 'NOT_A_STATUS' },
      { q: '' },
      { q: '@' },
      { q: 'x'.repeat(31) },
      { showHidden: '1' },
      { showHidden: 'yes' },
      { from: '2026-10-01' },
      { from: '2026-10-31', to: '2026-10-01' },
      { from: '2026-02-31', to: '2026-03-01' },
      { page: '2' },
      { limit: '50' },
    ]) {
      expect(ownerDealListQuerySchema.safeParse(query).success, JSON.stringify(query)).toBe(false);
    }
  });
});

describe('the deal type filter', () => {
  it('has four values, and ALL when none is given', () => {
    expect([...OWNER_KIND_FILTERS]).toEqual(['ALL', 'PAID', 'BARTER_LOCATION', 'BARTER_PRODUCTS']);
    expect(ownerKindOf({})).toBe('ALL');
    expect(ownerKindOf({ kind: 'BARTER_PRODUCTS' })).toBe('BARTER_PRODUCTS');
  });
  it('is taken by the summary and the deal list, and refused when unknown', () => {
    for (const schema of [ownerSummaryQuerySchema, ownerDealListQuerySchema]) {
      for (const kind of OWNER_KIND_FILTERS) expect(schema.safeParse({ kind }).success).toBe(true);
      expect(schema.safeParse({ kind: 'GIFT' }).success).toBe(false);
      expect(schema.safeParse({ kind: 'paid' }).success).toBe(false);
    }
  });
  it('can be combined with the dates', () => {
    expect(
      ownerSummaryQuerySchema.safeParse({ from: '2026-10-01', to: '2026-10-31', kind: 'PAID' })
        .success,
    ).toBe(true);
  });
});
