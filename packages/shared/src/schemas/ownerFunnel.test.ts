import { describe, expect, it } from 'vitest';
import {
  OWNER_CANCELLED_FROM,
  OWNER_FUNNEL_STAGES,
  ownerFunnelStagesFor,
  averageToTenth,
  conversionPercent,
  ownerFunnelQuerySchema,
  ownerLeaderboardsQuerySchema,
  withCompetitionRanks,
} from './ownerFunnel.js';

describe('conversionPercent', () => {
  it('is the whole percentage that went on, rounded half up', () => {
    expect(conversionPercent(1, 2)).toBe(50);
    expect(conversionPercent(1, 3)).toBe(33);
    expect(conversionPercent(2, 3)).toBe(67);
    expect(conversionPercent(1, 8)).toBe(13);
    expect(conversionPercent(0, 5)).toBe(0);
    expect(conversionPercent(5, 5)).toBe(100);
  });

  it('is null when nothing reached the earlier stage', () => {
    expect(conversionPercent(0, 0)).toBeNull();
  });
});

describe('averageToTenth', () => {
  it('rounds half up to one decimal and is null for nothing', () => {
    expect(averageToTenth(7, 2)).toBe(3.5);
    expect(averageToTenth(1, 3)).toBe(0.3);
    expect(averageToTenth(2, 3)).toBe(0.7);
    expect(averageToTenth(0, 4)).toBe(0);
    expect(averageToTenth(5, 0)).toBeNull();
  });
});

describe('withCompetitionRanks', () => {
  it('gives equal values one rank and skips the next', () => {
    const rows = [{ v: 9 }, { v: 7 }, { v: 7 }, { v: 7 }, { v: 3 }];
    expect(withCompetitionRanks(rows, (r) => r.v).map((r) => r.rank)).toEqual([1, 2, 2, 2, 5]);
  });

  it('keeps the order and handles no rows', () => {
    expect(withCompetitionRanks([], () => 0)).toEqual([]);
    const rows = [
      { id: 'a', v: 2 },
      { id: 'b', v: 2 },
    ];
    expect(withCompetitionRanks(rows, (r) => r.v).map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('ownerFunnelStagesFor', () => {
  const COMMON = [
    'DRAFTED',
    'PUBLISHED',
    'APPLIED',
    'CONFIRMED',
    'FEE_PAID',
    'CONTENT_UPLOADED',
    'APPROVED',
    'COMPLETED',
  ];
  const keys = (kind: Parameters<typeof ownerFunnelStagesFor>[0]) =>
    ownerFunnelStagesFor(kind).map((s) => s.key);

  it('has the common stages for every kind and for all kinds together', () => {
    expect(keys('ALL')).toEqual(COMMON);
    expect(keys('BARTER_LOCATION')).toEqual(COMMON);
  });
  it('adds Advance confirmed for normal deals only, and Products received for products deals only', () => {
    expect(keys('PAID')).toEqual([...COMMON.slice(0, 5), 'ADVANCE_CONFIRMED', ...COMMON.slice(5)]);
    expect(keys('BARTER_PRODUCTS')).toEqual([
      ...COMMON.slice(0, 5),
      'PRODUCT_RECEIVED',
      ...COMMON.slice(5),
    ]);
  });
  it('keeps the labels of the shared list', () => {
    const labels = ownerFunnelStagesFor('BARTER_PRODUCTS').map((s) => s.label);
    expect(labels).toContain('Products received');
    expect(labels).not.toContain('Advance confirmed');
  });
});

describe('the funnel and leaderboard queries', () => {
  for (const [name, schema] of [
    ['funnel', ownerFunnelQuerySchema],
    ['leaderboards', ownerLeaderboardsQuerySchema],
  ] as const) {
    it(`${name} takes both dates or neither and nothing else`, () => {
      expect(schema.safeParse({}).success).toBe(true);
      expect(schema.safeParse({ from: '2026-10-01', to: '2026-10-31' }).success).toBe(true);
      expect(schema.safeParse({ from: '2026-10-01' }).success).toBe(false);
      expect(schema.safeParse({ from: '2026-11-01', to: '2026-10-31' }).success).toBe(false);
      expect(schema.safeParse({ cursor: 'x' }).success).toBe(false);
    });
    it(`${name} takes a deal type, and refuses an unknown one`, () => {
      for (const kind of ['ALL', 'PAID', 'BARTER_LOCATION', 'BARTER_PRODUCTS']) {
        expect(schema.safeParse({ kind }).success).toBe(true);
      }
      expect(schema.safeParse({ kind: 'paid' }).success).toBe(false);
      expect(schema.safeParse({ kind: 'GIFT' }).success).toBe(false);
    });
  }
});

describe('the stage lists', () => {
  it('name ten funnel stages and nine cancelled-from lines, in order, without dashes', () => {
    expect(OWNER_FUNNEL_STAGES).toHaveLength(10);
    expect(OWNER_CANCELLED_FROM.map((s) => s.key)).toEqual([
      'OPEN',
      'CONFIRMED',
      'COMMISSION_PAID',
      'ADVANCE_PAID',
      'PRODUCT_RECEIVED',
      'CONTENT_UPLOADED',
      'REVISION_REQUESTED',
      'APPROVED',
      'UNKNOWN',
    ]);
    for (const s of [...OWNER_FUNNEL_STAGES, ...OWNER_CANCELLED_FROM]) {
      expect(s.label).not.toMatch(/[—]/);
    }
  });
});
