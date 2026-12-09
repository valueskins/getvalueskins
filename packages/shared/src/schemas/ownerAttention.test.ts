import { describe, expect, it } from 'vitest';
import { ownerAttentionQuerySchema, ownerAttentionResponseSchema } from './ownerAttention.js';

describe('ownerAttentionQuerySchema', () => {
  it('takes no field at all', () => {
    expect(ownerAttentionQuerySchema.safeParse({}).success).toBe(true);
    expect(ownerAttentionQuerySchema.safeParse({ from: '2026-10-01' }).success).toBe(false);
    expect(ownerAttentionQuerySchema.safeParse({ page: '2' }).success).toBe(false);
  });
});

describe('ownerAttentionResponseSchema', () => {
  it('accepts an empty list and an item with its deals', () => {
    expect(ownerAttentionResponseSchema.safeParse({ kind: 'ALL', items: [] }).success).toBe(true);
    expect(
      ownerAttentionResponseSchema.safeParse({
        kind: 'BARTER_PRODUCTS',
        items: [
          {
            type: 'SHIPPING_OVERDUE',
            group: null,
            count: 1,
            amountPaise: null,
            dealIds: ['c'],
          },
          {
            type: 'OWED_TO_CREATORS',
            group: 'FINAL_DUE',
            count: 2,
            amountPaise: 5000,
            dealIds: ['a', 'b'],
          },
          { type: 'WEBHOOK_PROBLEMS', group: null, count: 1, amountPaise: null, dealIds: [] },
        ],
      }).success,
    ).toBe(true);
  });
  it('refuses an item with a zero count', () => {
    expect(
      ownerAttentionResponseSchema.safeParse({
        kind: 'ALL',
        items: [{ type: 'OPEN_DISPUTES', group: null, count: 0, amountPaise: null, dealIds: [] }],
      }).success,
    ).toBe(false);
  });
});
