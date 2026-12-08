import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadAdpData } from '../../src/documents/adpData.js';
import { db } from '../../src/db/client.js';
import { dealEvents } from '../../src/db/schema/index.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { brandWithBilling, insertDeal } from '../helpers/deals.js';

beforeAll(resetDb);
beforeEach(truncateAll);
afterAll(closeDb);

describe('the event timeline of the deal record', () => {
  it('names each record for what it is, never as a payment not received', async () => {
    const brand = await brandWithBilling();
    const deal = await insertDeal(brand.user.id, 'COMMISSION_PAID');
    const kinds = [
      { kind: 'PAYMENT_CONFIRMED', stage: 'ADVANCE' },
      { kind: 'FEE_CAPTURED_DEAL_CHANGED' },
      { kind: 'EXTRA_PAYMENT_ON_PAID_ORDER' },
      { kind: 'FEE_AMOUNT_MISMATCH' },
    ];
    await db.insert(dealEvents).values(
      kinds.map((metadata, i) => ({
        dealId: deal.id,
        actorType: 'SYSTEM' as const,
        fromStatus: 'COMMISSION_PAID' as const,
        toStatus: 'COMMISSION_PAID' as const,
        metadata,
        createdAt: new Date(Date.UTC(2026, 9, 1, 0, i)),
      })),
    );

    const data = await loadAdpData(deal.id);
    expect(data.events.map((e) => e.change)).toEqual([
      'Payment confirmed (advance)',
      'Fee paid after the deal changed',
      'Extra payment on a paid order',
      'Fee amount did not match',
    ]);
  });
});
