import { describe, expect, it } from 'vitest';
import { istMonthOf, monthsBetween, ownerRangeInstants } from '../../src/owner/range.js';

/** An instant written as India Standard Time wall-clock time. */
const ist = (wallClock: string) => new Date(`${wallClock}+05:30`);

describe('ownerRangeInstants', () => {
  it('is null for all time', () => {
    expect(ownerRangeInstants(null)).toBeNull();
  });

  it('starts at 00:00 India Standard Time on from and ends at 00:00 on the day after to', () => {
    const r = ownerRangeInstants({ from: '2026-10-01', to: '2026-10-31' })!;
    expect(r.start.toISOString()).toBe('2026-09-30T18:30:00.000Z');
    expect(r.end.toISOString()).toBe('2026-10-31T18:30:00.000Z');
  });

  it('keeps the last second of to in and the first second of the next day out', () => {
    const r = ownerRangeInstants({ from: '2026-10-01', to: '2026-10-31' })!;
    const inside = (d: Date) => d >= r.start && d < r.end;
    expect(inside(ist('2026-10-01T00:00:00'))).toBe(true);
    expect(inside(ist('2026-09-30T23:59:59'))).toBe(false);
    expect(inside(ist('2026-10-31T23:59:59'))).toBe(true);
    expect(inside(ist('2026-11-01T00:00:00'))).toBe(false);
  });

  it('crosses the year end', () => {
    const r = ownerRangeInstants({ from: '2026-12-31', to: '2026-12-31' })!;
    expect(r.start.getTime()).toBe(ist('2026-12-31T00:00:00').getTime());
    expect(r.end.getTime()).toBe(ist('2027-01-01T00:00:00').getTime());
  });

  it('handles 29 February in a leap year', () => {
    const r = ownerRangeInstants({ from: '2028-02-29', to: '2028-02-29' })!;
    expect(r.end.getTime()).toBe(ist('2028-03-01T00:00:00').getTime());
  });
});

describe('istMonthOf', () => {
  it('uses the India Standard Time month, not the UTC one', () => {
    // 1 November 00:10 India Standard Time is still 31 October in UTC.
    expect(istMonthOf(ist('2026-11-01T00:10:00'))).toBe('2026-11');
    expect(istMonthOf(ist('2026-10-31T23:59:59'))).toBe('2026-10');
    expect(istMonthOf(ist('2027-01-01T00:00:00'))).toBe('2027-01');
  });
});

describe('monthsBetween', () => {
  it('lists every month, both ends included, across a year end', () => {
    expect(monthsBetween('2026-11', '2027-02')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
  });

  it('is one month when first and last are the same', () => {
    expect(monthsBetween('2026-10', '2026-10')).toEqual(['2026-10']);
  });

  it('is empty when first is after last', () => {
    expect(monthsBetween('2026-11', '2026-10')).toEqual([]);
  });
});
