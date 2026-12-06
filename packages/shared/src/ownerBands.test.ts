import { describe, expect, it } from 'vitest';
import { OWNER_AGE_BANDS, OWNER_FOLLOWER_BANDS, ownerBandOf } from './ownerBands.js';

const key = (bands: typeof OWNER_AGE_BANDS, value: number) =>
  ownerBandOf(bands, value)?.key ?? null;

describe('owner age bands', () => {
  it('puts each edge in one band', () => {
    expect(key(OWNER_AGE_BANDS, 18)).toBe('age-18-24');
    expect(key(OWNER_AGE_BANDS, 24)).toBe('age-18-24');
    expect(key(OWNER_AGE_BANDS, 25)).toBe('age-25-34');
    expect(key(OWNER_AGE_BANDS, 34)).toBe('age-25-34');
    expect(key(OWNER_AGE_BANDS, 35)).toBe('age-35-44');
    expect(key(OWNER_AGE_BANDS, 44)).toBe('age-35-44');
    expect(key(OWNER_AGE_BANDS, 45)).toBe('age-45-up');
    expect(key(OWNER_AGE_BANDS, 99)).toBe('age-45-up');
  });

  it('has no band below 18', () => {
    expect(key(OWNER_AGE_BANDS, 17)).toBeNull();
  });
});

describe('owner follower bands', () => {
  it('starts each band at its first number, so no count is in two bands', () => {
    expect(key(OWNER_FOLLOWER_BANDS, 0)).toBe('followers-0');
    expect(key(OWNER_FOLLOWER_BANDS, 9_999)).toBe('followers-0');
    expect(key(OWNER_FOLLOWER_BANDS, 10_000)).toBe('followers-10k');
    expect(key(OWNER_FOLLOWER_BANDS, 49_999)).toBe('followers-10k');
    expect(key(OWNER_FOLLOWER_BANDS, 50_000)).toBe('followers-50k');
    expect(key(OWNER_FOLLOWER_BANDS, 99_999)).toBe('followers-50k');
    expect(key(OWNER_FOLLOWER_BANDS, 100_000)).toBe('followers-100k');
    expect(key(OWNER_FOLLOWER_BANDS, 499_999)).toBe('followers-100k');
    expect(key(OWNER_FOLLOWER_BANDS, 500_000)).toBe('followers-500k');
    expect(key(OWNER_FOLLOWER_BANDS, 12_000_000)).toBe('followers-500k');
  });

  it('leaves a negative or fractional count out', () => {
    expect(key(OWNER_FOLLOWER_BANDS, -1)).toBeNull();
    expect(key(OWNER_FOLLOWER_BANDS, 1.5)).toBeNull();
  });

  it('has bands that follow on from each other with no gap', () => {
    OWNER_FOLLOWER_BANDS.slice(1).forEach((band, i) => {
      expect(band.min).toBe(OWNER_FOLLOWER_BANDS[i]!.max! + 1);
    });
    OWNER_AGE_BANDS.slice(1).forEach((band, i) => {
      expect(band.min).toBe(OWNER_AGE_BANDS[i]!.max! + 1);
    });
  });
});
