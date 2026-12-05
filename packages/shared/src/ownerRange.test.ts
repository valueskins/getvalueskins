import { describe, expect, it } from 'vitest';
import { ownerPresetDates } from './ownerRange.js';

/** An instant given as India Standard Time wall-clock time. */
const ist = (wallClock: string) => new Date(`${wallClock}+05:30`);

describe('ownerPresetDates', () => {
  it('this month runs from the 1st to today, in India Standard Time', () => {
    expect(ownerPresetDates('this-month', ist('2026-12-06T10:00:00'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-06',
    });
  });

  it('uses the India Standard Time day, not the UTC one, either side of midnight', () => {
    // 1 December 00:10 India Standard Time is still 30 November in UTC.
    expect(ownerPresetDates('this-month', ist('2026-12-01T00:10:00'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-01',
    });
    // 30 November 23:50 India Standard Time.
    expect(ownerPresetDates('this-month', ist('2026-11-30T23:50:00'))).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
  });

  it('last month is the whole previous month, across a year end and in February', () => {
    expect(ownerPresetDates('last-month', ist('2027-01-01T00:05:00'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(ownerPresetDates('last-month', ist('2028-03-15T12:00:00'))).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
    expect(ownerPresetDates('last-month', ist('2027-03-31T23:59:00'))).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
    });
  });

  it('the last 90 days are today and the 89 days before it', () => {
    expect(ownerPresetDates('last-90-days', ist('2026-12-06T09:00:00'))).toEqual({
      from: '2026-09-08',
      to: '2026-12-06',
    });
    expect(ownerPresetDates('last-90-days', ist('2027-01-15T09:00:00'))).toEqual({
      from: '2026-10-18',
      to: '2027-01-15',
    });
  });

  it('all time has no dates', () => {
    expect(ownerPresetDates('all', ist('2026-12-06T09:00:00'))).toBeNull();
  });
});
