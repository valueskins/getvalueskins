import { addressWaitCutoff, dealsWaitingForAddress } from '../shipping/jobs.js';
import { sendOncePerDay, tally } from './dailyOnce.js';
import type { JobCounts, JobDefinition } from './types.js';

/**
 * Email 22 to the creator, daily at 10:00 IST: the fee of a products deal was paid more than 24 hours
 * ago and there is still no shipping address (SPEC 14).
 */
export const shippingAddressReminderJob: JobDefinition = {
  name: 'shipping-address-reminder',
  schedule: '0 10 * * *',
  description: 'Email 22: the creator has not added a shipping address 24 hours after the fee',
  async run(ctx): Promise<JobCounts> {
    const rows = await dealsWaitingForAddress(addressWaitCutoff(ctx.now()));
    const counts: JobCounts = { selected: rows.length };
    for (const deal of rows) {
      if (deal.creatorId === null) continue;
      const outcome = await sendOncePerDay(ctx, {
        template: 'SHIPPING_ADDRESS_REMINDER',
        dealId: deal.id,
        userId: deal.creatorId,
        data: { dealShortId: deal.shortId, dealTitle: deal.title ?? '' },
      });
      tally(counts, outcome);
    }
    return counts;
  },
};
