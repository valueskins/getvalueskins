import { describe, expect, it } from 'vitest';
import { formatDuration, formatMoneyShort } from '@/components/owner/ui/format';

describe('formatMoneyShort (paise in, short Indian form out)', () => {
  it.each([
    [0, '₹0'],
    [100, '₹1'],
    [99_900, '₹999'],
    [99_950, '₹1K'],
    [100_000, '₹1K'],
    [200_000, '₹2K'],
    [250_000, '₹2.5K'],
    [9_999_000, '₹1L'],
    [10_000_000, '₹1L'],
    [12_000_000, '₹1.2L'],
    [1_000_000_000, '₹1Cr'],
    [1_500_000_000, '₹1.5Cr'],
    [15_000_000_000, '₹15Cr'],
    [-200_000, '-₹2K'],
  ])('%s paise is %s', (paise, text) => {
    expect(formatMoneyShort(paise)).toBe(text);
  });

  it('promotes a value that rounds up to the next unit', () => {
    // ₹99,96,000 is 99.96 L, which rounds to 100 L, written 1Cr.
    expect(formatMoneyShort(999_600_000)).toBe('₹1Cr');
    // ₹99,960 is 99.96 K, which rounds to 100 K, written 1L.
    expect(formatMoneyShort(9_996_000)).toBe('₹1L');
  });

  it('groups large crore values the Indian way', () => {
    expect(formatMoneyShort(1_250_000_000_000)).toBe('₹1,250Cr');
  });

  it('gives nothing for a value that is not a number', () => {
    expect(formatMoneyShort(Number.NaN)).toBe('');
  });
});

describe('formatDuration (hours in)', () => {
  it.each([
    [0.4, 'Under 1 h'],
    [1, '1 h'],
    [5, '5 h'],
    [5.4, '5 h'],
    [47, '47 h'],
    [47.4, '47 h'],
    [47.6, '2.0 days'],
    [48, '2.0 days'],
    [84, '3.5 days'],
    [240, '10.0 days'],
  ])('%s hours is %s', (hours, text) => {
    expect(formatDuration(hours)).toBe(text);
  });

  it('says it is not known for a missing or negative value', () => {
    expect(formatDuration(null)).toBe('Not known');
    expect(formatDuration(undefined)).toBe('Not known');
    expect(formatDuration(-1)).toBe('Not known');
  });
});
