import { describe, expect, it } from 'vitest';
import {
  APPLICATION_STATUSES,
  CANCELLED_BY_ROLES,
  DEAL_EVENT_ACTOR_TYPES,
  DEAL_KINDS,
  PRODUCT_DISPOSITIONS,
  DEAL_STATUSES,
  DISPUTE_STATUSES,
  EMAIL_LOG_STATUSES,
  INVOICE_KINDS,
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
  DIRECT_PAYMENT_STAGES,
  USER_ROLES,
} from './enums.js';

describe('SPEC section 15 enums', () => {
  it('matches every enum exactly', () => {
    expect(DEAL_STATUSES).toEqual([
      'DRAFT',
      'OPEN',
      'CONFIRMED',
      'COMMISSION_PAID',
      'ADVANCE_PAID',
      'PRODUCT_RECEIVED',
      'CONTENT_UPLOADED',
      'REVISION_REQUESTED',
      'APPROVED',
      'COMPLETED',
      'CANCELLED',
    ]);
    expect(USER_ROLES).toEqual(['CREATOR', 'BRAND']);
    expect(CANCELLED_BY_ROLES).toEqual(['BRAND', 'ADMIN']);
    expect(APPLICATION_STATUSES).toEqual(['APPLIED', 'CONFIRMED', 'REJECTED']);
    expect(PAYMENT_TYPES).toEqual(['COMMISSION']);
    expect(PAYMENT_STATUSES).toEqual(['CREATED', 'CAPTURED', 'FAILED']);
    expect(DIRECT_PAYMENT_STAGES).toEqual(['ADVANCE', 'FINAL']);
    expect(INVOICE_KINDS).toEqual([
      'COMMISSION_TAX_INVOICE',
      'ADVANCE_PAYMENT_RECORD',
      'FINAL_PAYMENT_RECORD',
    ]);
    expect(DEAL_EVENT_ACTOR_TYPES).toEqual(['USER', 'SYSTEM', 'ADMIN']);
    expect(EMAIL_LOG_STATUSES).toEqual(['QUEUED', 'SENT', 'FAILED']);
    expect(DISPUTE_STATUSES).toEqual(['OPEN', 'RESOLVED']);
    expect(DEAL_KINDS).toEqual(['PAID', 'BARTER_LOCATION', 'BARTER_PRODUCTS']);
    expect(PRODUCT_DISPOSITIONS).toEqual(['KEEP', 'RETURN']);
  });
});
