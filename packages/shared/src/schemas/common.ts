import { z } from 'zod';
import { isValidCalendarDateString } from '../dealStateMachine.js';

export const CALENDAR_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** A YYYY-MM-DD calendar date string, e.g. a deal deadline. */
export const dateStringSchema = z
  .string()
  .regex(CALENDAR_DATE_REGEX, 'Expected a date in YYYY-MM-DD format')
  .refine(isValidCalendarDateString, { message: 'Not a valid calendar date' });

/**
 * Largest amount a brand can type, in whole rupees. A technical bound, not a business rule: it keeps
 * `budgetPaise * COMMISSION_PERCENT_BPS` a safe integer in money.ts.
 */
export const MAX_BUDGET_RUPEES = 100_000_000_000;
