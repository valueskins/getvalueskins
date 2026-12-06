import { describe, expect, it } from 'vitest';
import {
  ownerBucketKey,
  ownerBucketKeys,
  ownerPresetDates,
  ownerPreviousRange,
  ownerRangeDays,
  ownerSeriesBucket,
} from './ownerRange.js';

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

describe('ownerPreviousRange', () => {
  const prev = (from: string, to: string) => ownerPreviousRange({ from, to });

  it('has none for all time', () => {
    expect(ownerPreviousRange(null)).toBeNull();
  });

  it('compares month to date with the same days of the month before', () => {
    expect(prev('2026-12-01', '2026-12-06')).toEqual({ from: '2026-11-01', to: '2026-11-06' });
    expect(prev('2026-12-01', '2026-12-01')).toEqual({ from: '2026-11-01', to: '2026-11-01' });
  });

  it('ends on the last day of a shorter month', () => {
    expect(prev('2026-03-01', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(prev('2026-05-01', '2026-05-31')).toEqual({ from: '2026-04-01', to: '2026-04-30' });
    expect(prev('2026-03-01', '2026-03-30')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(prev('2028-03-01', '2028-03-30')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('compares a whole month with the whole month before, whichever length', () => {
    expect(prev('2026-11-01', '2026-11-30')).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(prev('2026-03-01', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(prev('2026-02-01', '2026-02-28')).toEqual({ from: '2026-01-01', to: '2026-01-31' });
    expect(prev('2028-02-01', '2028-02-29')).toEqual({ from: '2028-01-01', to: '2028-01-31' });
  });

  it('crosses a year end', () => {
    expect(prev('2027-01-01', '2027-01-15')).toEqual({ from: '2026-12-01', to: '2026-12-15' });
    expect(prev('2027-01-01', '2027-01-31')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('compares any other range with the period of the same length just before', () => {
    expect(prev('2026-11-10', '2026-11-19')).toEqual({ from: '2026-10-31', to: '2026-11-09' });
    expect(prev('2026-12-06', '2026-12-06')).toEqual({ from: '2026-12-05', to: '2026-12-05' });
    expect(prev('2026-03-05', '2026-03-10')).toEqual({ from: '2026-02-27', to: '2026-03-04' });
    expect(prev('2028-03-05', '2028-03-10')).toEqual({ from: '2028-02-28', to: '2028-03-04' });
    expect(prev('2026-01-02', '2026-01-04')).toEqual({ from: '2025-12-30', to: '2026-01-01' });
    // A range over several months is not a month.
    expect(prev('2026-10-01', '2026-12-31')).toEqual({ from: '2026-07-01', to: '2026-09-30' });
  });

  it('gives the last 90 days the 90 days before them', () => {
    const range = ownerPresetDates('last-90-days', ist('2026-12-06T10:00:00'))!;
    expect(ownerRangeDays(range)).toBe(90);
    expect(ownerPreviousRange(range)).toEqual({ from: '2026-06-10', to: '2026-09-07' });
  });

  it('always has the same length as the range, unless it is a month', () => {
    const range = { from: '2026-02-20', to: '2026-03-12' };
    const previous = ownerPreviousRange(range)!;
    expect(ownerRangeDays(previous)).toBe(ownerRangeDays(range));
  });
});

describe('the series buckets', () => {
  it('is a day up to 90 days, a week up to 400 days and a month beyond that', () => {
    expect(ownerSeriesBucket(1)).toBe('day');
    expect(ownerSeriesBucket(90)).toBe('day');
    expect(ownerSeriesBucket(91)).toBe('week');
    expect(ownerSeriesBucket(400)).toBe('week');
    expect(ownerSeriesBucket(401)).toBe('month');
  });

  it('starts a week on Monday, across month and year ends', () => {
    // 6 December 2026 is a Sunday: its week began on Monday 30 November.
    expect(ownerBucketKey('2026-12-06', 'week')).toBe('2026-11-30');
    expect(ownerBucketKey('2026-11-30', 'week')).toBe('2026-11-30');
    expect(ownerBucketKey('2026-12-07', 'week')).toBe('2026-12-07');
    // 1 January 2027 is a Friday: Monday 28 December 2026.
    expect(ownerBucketKey('2027-01-01', 'week')).toBe('2026-12-28');
    // Leap day 2028 is a Tuesday.
    expect(ownerBucketKey('2028-02-29', 'week')).toBe('2028-02-28');
  });

  it('lists every day, week and month of a range with none missing', () => {
    expect(ownerBucketKeys({ from: '2026-02-27', to: '2026-03-02' }, 'day')).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
      '2026-03-02',
    ]);
    expect(ownerBucketKeys({ from: '2026-12-02', to: '2026-12-16' }, 'week')).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
    ]);
    expect(ownerBucketKeys({ from: '2026-11-15', to: '2027-02-03' }, 'month')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(ownerBucketKeys({ from: '2026-12-06', to: '2026-12-06' }, 'day')).toEqual([
      '2026-12-06',
    ]);
  });
});
