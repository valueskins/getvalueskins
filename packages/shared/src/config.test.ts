import { describe, expect, it } from 'vitest';
import {
  COMMISSION_FLAT_PAISE,
  CONTENT_DUE_DAYS_MAX,
  CONTENT_DUE_DAYS_MIN,
  COURIER_NAME_MAX,
  COURIER_NAME_MIN,
  GST_RATE_BPS,
  MAX_PRODUCT_LINES,
  MIN_BARTER_MONEY_PAISE,
  MIN_BUDGET_PAISE,
  MIN_PRODUCT_LINES,
  MIN_PRODUCT_VALUE_PAISE,
  PRODUCT_NAME_MAX,
  PRODUCT_NAME_MIN,
  PRODUCT_QUANTITY_MAX,
  PRODUCT_QUANTITY_MIN,
  SHIP_WITHIN_DAYS_MAX,
  SHIP_WITHIN_DAYS_MIN,
} from './config.js';
import { roundHalfUp } from './money.js';

describe('MIN_BUDGET_PAISE', () => {
  it('is above the whole fee, GST included, so a later fee change cannot slip under it', () => {
    const feeWithGst =
      COMMISSION_FLAT_PAISE + roundHalfUp(COMMISSION_FLAT_PAISE * GST_RATE_BPS, 10_000);

    expect(feeWithGst).toBe(88_500);
    expect(MIN_BUDGET_PAISE).toBeGreaterThan(feeWithGst);
  });

  it('is ₹2,000, in whole rupees', () => {
    expect(MIN_BUDGET_PAISE).toBe(200_000);
    expect(MIN_BUDGET_PAISE % 100).toBe(0);
  });
});

describe('barter limits (docs/BARTER_PLAN.md section 2)', () => {
  it('has the limits the plan names', () => {
    expect([MIN_PRODUCT_LINES, MAX_PRODUCT_LINES]).toEqual([1, 10]);
    expect([PRODUCT_NAME_MIN, PRODUCT_NAME_MAX]).toEqual([2, 100]);
    expect([PRODUCT_QUANTITY_MIN, PRODUCT_QUANTITY_MAX]).toEqual([1, 100]);
    expect([COURIER_NAME_MIN, COURIER_NAME_MAX]).toEqual([2, 60]);
    expect([SHIP_WITHIN_DAYS_MIN, SHIP_WITHIN_DAYS_MAX]).toEqual([1, 15]);
    expect([CONTENT_DUE_DAYS_MIN, CONTENT_DUE_DAYS_MAX]).toEqual([1, 30]);
  });

  it('has a minimum of ₹1 for barter money and for the product value, in whole rupees', () => {
    expect(MIN_BARTER_MONEY_PAISE).toBe(100);
    expect(MIN_PRODUCT_VALUE_PAISE).toBe(100);
  });
});
