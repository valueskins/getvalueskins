import { describe, expect, it } from 'vitest';
import { ownerLoginCodeSchema, ownerLoginVerifySchema, ownerSummaryQuerySchema } from './owner.js';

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
