import { describe, expect, it } from 'vitest';
import { ownerLoginCodeSchema, ownerLoginVerifySchema } from './owner.js';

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
