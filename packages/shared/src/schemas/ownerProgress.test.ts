import { describe, expect, it } from 'vitest';
import {
  OWNER_PROGRESS_GROUPS,
  ownerHealthQuerySchema,
  ownerInProgressQuerySchema,
} from './ownerProgress.js';

describe('ownerInProgressQuerySchema', () => {
  it('takes no field at all', () => {
    expect(ownerInProgressQuerySchema.safeParse({}).success).toBe(true);
    expect(ownerInProgressQuerySchema.safeParse({ from: '2026-10-01' }).success).toBe(false);
    expect(ownerInProgressQuerySchema.safeParse({ page: '2' }).success).toBe(false);
  });
});

describe('ownerHealthQuerySchema', () => {
  it('takes both dates or neither', () => {
    expect(ownerHealthQuerySchema.safeParse({}).success).toBe(true);
    expect(ownerHealthQuerySchema.safeParse({ from: '2026-10-01', to: '2026-10-31' }).success).toBe(
      true,
    );
    expect(ownerHealthQuerySchema.safeParse({ from: '2026-10-01' }).success).toBe(false);
  });

  it('refuses a start after the end, a date that is not real and unknown fields', () => {
    expect(ownerHealthQuerySchema.safeParse({ from: '2026-11-01', to: '2026-10-31' }).success).toBe(
      false,
    );
    expect(ownerHealthQuerySchema.safeParse({ from: '2026-02-31', to: '2026-03-01' }).success).toBe(
      false,
    );
    expect(ownerHealthQuerySchema.safeParse({ cursor: 'x' }).success).toBe(false);
  });
});

describe('OWNER_PROGRESS_GROUPS', () => {
  it('names seven groups once each, in display order, with plain labels', () => {
    expect(OWNER_PROGRESS_GROUPS.map((g) => g.key)).toEqual([
      'ADVANCE_DUE',
      'ADVANCE_RECORDED',
      'ADVANCE_PAID',
      'CONTENT',
      'FINAL_DUE',
      'FINAL_RECORDED',
      'DISPUTED',
    ]);
    for (const g of OWNER_PROGRESS_GROUPS) expect(g.label).not.toMatch(/[—]/);
  });
});
