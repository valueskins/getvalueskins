import { and, eq, gte, lt, notExists, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { dealReturns, deals } from '../db/schema/index.js';
import { standingReturn } from '../shipping/returnView.js';
import { DAY_MS, sendOncePerDay, tally } from './dailyOnce.js';
import type { JobCounts, JobDefinition } from './types.js';

/**
 * Email 31 to the creator, daily at 10:00 IST: a return has been due with none recorded for more than
 * 48 hours (SPEC 14). The 48 hours start at approval, or again when the brand marks one not received.
 */
export const returnDueReminderJob: JobDefinition = {
  name: 'return-due-reminder',
  schedule: '0 10 * * *',
  description: 'Email 31: the creator has not recorded a return 48 hours after it fell due',
  async run(ctx): Promise<JobCounts> {
    const cutoff = new Date(ctx.now().getTime() - 2 * DAY_MS);
    const refusedSince = db
      .select({ one: sql`1` })
      .from(dealReturns)
      .where(and(eq(dealReturns.dealId, deals.id), gte(dealReturns.disputedAt, cutoff)));
    const rows = await db
      .select({
        id: deals.id,
        shortId: deals.shortId,
        title: deals.title,
        creatorId: deals.creatorId,
      })
      .from(deals)
      .where(
        and(
          eq(deals.kind, 'BARTER_PRODUCTS'),
          eq(deals.productDisposition, 'RETURN'),
          eq(deals.status, 'APPROVED'),
          lt(deals.approvedAt, cutoff),
          notExists(standingReturn()),
          notExists(refusedSince),
        ),
      );

    const counts: JobCounts = { selected: rows.length };
    for (const deal of rows) {
      if (deal.creatorId === null) continue;
      const outcome = await sendOncePerDay(ctx, {
        template: 'RETURN_DUE_REMINDER',
        dealId: deal.id,
        userId: deal.creatorId,
        data: { dealShortId: deal.shortId, dealTitle: deal.title ?? '' },
      });
      tally(counts, outcome);
    }
    return counts;
  },
};
