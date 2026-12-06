import { describe, expect, it } from 'vitest';
import {
  INDIAN_STATES_AND_UNION_TERRITORIES,
  PIN_CODE_REGEX,
  maskShippingAddress,
  normalizeMobile,
} from './shippingAddress.js';

describe('INDIAN_STATES_AND_UNION_TERRITORIES', () => {
  it('has 28 states then 8 union territories, with no duplicates', () => {
    expect(INDIAN_STATES_AND_UNION_TERRITORIES).toHaveLength(36);
    expect(new Set(INDIAN_STATES_AND_UNION_TERRITORIES).size).toBe(36);
    expect(INDIAN_STATES_AND_UNION_TERRITORIES[27]).toBe('West Bengal');
    expect(INDIAN_STATES_AND_UNION_TERRITORIES.slice(28)).toEqual([
      'Andaman and Nicobar Islands',
      'Chandigarh',
      'Dadra and Nagar Haveli and Daman and Diu',
      'Delhi',
      'Jammu and Kashmir',
      'Ladakh',
      'Lakshadweep',
      'Puducherry',
    ]);
  });

  it('has no dash or ampersand, as the copy rules ask', () => {
    for (const state of INDIAN_STATES_AND_UNION_TERRITORIES) {
      expect(state).not.toMatch(/[&–—]/);
    }
  });
});

describe('PIN_CODE_REGEX', () => {
  it('takes six digits not starting with 0', () => {
    expect(PIN_CODE_REGEX.test('560001')).toBe(true);
    expect(PIN_CODE_REGEX.test('110001')).toBe(true);
  });

  it('refuses a leading 0, a wrong length and non-digits', () => {
    for (const bad of ['060001', '56000', '5600011', '56 0001', 'abcdef', '']) {
      expect(PIN_CODE_REGEX.test(bad)).toBe(false);
    }
  });
});

describe('normalizeMobile', () => {
  it('accepts ten digits starting 6 to 9', () => {
    for (const first of ['6', '7', '8', '9']) {
      expect(normalizeMobile(`${first}876543210`)).toBe(`${first}876543210`);
    }
  });

  it('removes a leading +91 or 0, and ignores spaces and hyphens', () => {
    expect(normalizeMobile('+91 98765 43210')).toBe('9876543210');
    expect(normalizeMobile('+919876543210')).toBe('9876543210');
    expect(normalizeMobile('09876543210')).toBe('9876543210');
    expect(normalizeMobile('98765-43210')).toBe('9876543210');
  });

  it('refuses a number starting 0 to 5, a wrong length and stray characters', () => {
    for (const bad of [
      '5876543210',
      '0876543210',
      '987654321',
      '98765432100',
      '+9198765432',
      '+91 0987654321',
      '91 9876543210',
      '98765 4321a',
      '',
    ]) {
      expect(normalizeMobile(bad)).toBeNull();
    }
  });
});

describe('maskShippingAddress', () => {
  it('shows initials, city and state', () => {
    expect(
      maskShippingAddress({ recipientName: 'Priya Sharma', city: 'Pune', state: 'Maharashtra' }),
    ).toEqual({ recipientInitials: 'P.S.', city: 'Pune', state: 'Maharashtra' });
  });

  it('handles one name, upper-cases, and keeps at most three initials', () => {
    const at = (recipientName: string) =>
      maskShippingAddress({ recipientName, city: 'Pune', state: 'Maharashtra' }).recipientInitials;
    expect(at('priya')).toBe('P.');
    expect(at('Mary Anne Van Der Berg')).toBe('M.A.V.');
    expect(at('A. P. J. Abdul')).toBe('A.P.J.');
    expect(at('Anne-Marie  O’Neil')).toBe('A.M.O.');
  });

  it('works for letters in other scripts', () => {
    expect(
      maskShippingAddress({ recipientName: 'प्रिया शर्मा', city: 'Pune', state: 'Maharashtra' })
        .recipientInitials,
    ).toBe('प.श.');
  });

  it('never carries more than the initials of the name', () => {
    const masked = maskShippingAddress({
      recipientName: 'Priya Sharma',
      city: 'Pune',
      state: 'Maharashtra',
    });
    expect(Object.keys(masked).sort()).toEqual(['city', 'recipientInitials', 'state']);
    expect(JSON.stringify(masked)).not.toMatch(/Priya|Sharma/);
  });
});
