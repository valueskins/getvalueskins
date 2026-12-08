import { and, eq, isNull, lt } from 'drizzle-orm';
import { db } from '../db/client.js';
import { dealReturns, deals } from '../db/schema/index.js';
import { DAY_MS, sendOncePerDay, tally } from './dailyOnce.js';
import type { JobCounts, JobDefinition } from './types.js';

/**
 * Email 32 to the brand, daily at 10:00 IST: a return the creator recorded has waited more than 3 days
 * for the brand to confirm it or say it did not come back (SPEC 14).
 */
export const returnConfirmReminderJob: JobDefinition = {
  name: 'return-confirm-reminder',
  schedule: '0 10 * * *',
  description: 'Email 32: the brand has not confirmed a recorded return 3 days later',
  async run(ctx): Promise<JobCounts> {
    const cutoff = new Date(ctx.now().getTime() - 3 * DAY_MS);
    const rows = await db
      .select({
        dealId: deals.id,
        shortId: deals.shortId,
        title: deals.title,
        brandId: deals.brandId,
        courierName: dealReturns.courierName,
        trackingId: dealReturns.trackingId,
      })
      .from(dealReturns)
      .innerJoin(deals, eq(dealReturns.dealId, deals.id))
      .where(
        and(
          isNull(dealReturns.returnedAt),
          isNull(dealReturns.disputedAt),
          lt(dealReturns.recordedAt, cutoff),
          eq(deals.status, 'APPROVED'),
        ),
      );

    const counts: JobCounts = { selected: rows.length };
    for (const row of rows) {
      const outcome = await sendOncePerDay(ctx, {
        template: 'RETURN_CONFIRM_REMINDER',
        dealId: row.dealId,
        userId: row.brandId,
        data: {
          dealShortId: row.shortId,
          dealTitle: row.title ?? '',
          courierName: row.courierName,
          trackingId: row.trackingId,
        },
      });
      tally(counts, outcome);
    }
    return counts;
  },
};
