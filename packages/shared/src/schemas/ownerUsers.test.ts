import { describe, expect, it } from 'vitest';
import {
  ownerBrandListQuerySchema,
  ownerCreatorListQuerySchema,
  ownerUsersSummaryQuerySchema,
} from './ownerUsers.js';

describe('ownerUsersSummaryQuerySchema', () => {
  it('takes both dates or neither, and nothing else', () => {
    expect(ownerUsersSummaryQuerySchema.safeParse({}).success).toBe(true);
    expect(
      ownerUsersSummaryQuerySchema.safeParse({ from: '2026-09-01', to: '2026-09-30' }).success,
    ).toBe(true);
    expect(ownerUsersSummaryQuerySchema.safeParse({ from: '2026-09-01' }).success).toBe(false);
    expect(
      ownerUsersSummaryQuerySchema.safeParse({ from: '2026-09-30', to: '2026-09-01' }).success,
    ).toBe(false);
    expect(ownerUsersSummaryQuerySchema.safeParse({ page: '2' }).success).toBe(false);
  });
});

describe('ownerCreatorListQuerySchema', () => {
  it('trims the search, drops a leading @ and keeps the city and onboarded filters', () => {
    const parsed = ownerCreatorListQuerySchema.parse({
      q: '  @TestCreator ',
      city: ' Pune ',
      onboarded: 'false',
      cursor: 'abc',
    });
    expect(parsed).toEqual({ q: 'TestCreator', city: 'Pune', onboarded: 'false', cursor: 'abc' });
  });

  it('refuses an empty or long search, a bad onboarded value, and page or unknown fields', () => {
    for (const bad of [
      { q: '   ' },
      { q: '@' },
      { q: 'x'.repeat(41) },
      { city: '' },
      { city: 'x'.repeat(101) },
      { onboarded: 'yes' },
      { page: '2' },
      { limit: '10' },
    ]) {
      expect(ownerCreatorListQuerySchema.safeParse(bad).success).toBe(false);
    }
  });

  it('checks the date range like the other owner queries', () => {
    expect(ownerCreatorListQuerySchema.safeParse({ to: '2026-09-30' }).success).toBe(false);
    expect(
      ownerCreatorListQuerySchema.safeParse({ from: '2026-09-01', to: '2026-09-30' }).success,
    ).toBe(true);
  });
});

describe('ownerBrandListQuerySchema', () => {
  it('takes a search and a cursor, and refuses the creator filters', () => {
    expect(ownerBrandListQuerySchema.parse({ q: '@brand' })).toEqual({ q: 'brand' });
    expect(ownerBrandListQuerySchema.safeParse({ city: 'Pune' }).success).toBe(false);
    expect(ownerBrandListQuerySchema.safeParse({ onboarded: 'true' }).success).toBe(false);
  });
});
