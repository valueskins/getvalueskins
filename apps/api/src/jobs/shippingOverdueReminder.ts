import { formatIstDate, todayIST } from '@valueskins/shared';
import { and, eq, lt, notExists } from 'drizzle-orm';
import { db } from '../db/client.js';
import { deals } from '../db/schema/index.js';
import { standingShipment } from '../shipping/shipmentView.js';
import { sendOncePerDay, tally } from './dailyOnce.js';
import type { JobCounts, JobDefinition } from './types.js';

/**
 * Email 27 to the brand, daily at 10:00 IST, while shipping is overdue (SPEC 14): the ship-by date has
 * passed and no shipment waits for the creator or was received. The same rule as `shippingOverdue`.
 */
export const shippingOverdueReminderJob: JobDefinition = {
  name: 'shipping-overdue',
  schedule: '0 10 * * *',
  description: 'Email 27: the brand has not shipped the products by the ship-by date',
  async run(ctx): Promise<JobCounts> {
    const rows = await db
      .select({
        id: deals.id,
        shortId: deals.shortId,
        title: deals.title,
        brandId: deals.brandId,
        shipByDate: deals.shipByDate,
      })
      .from(deals)
      .where(
        and(
          eq(deals.kind, 'BARTER_PRODUCTS'),
          eq(deals.status, 'COMMISSION_PAID'),
          lt(deals.shipByDate, todayIST(ctx.now())),
          notExists(standingShipment()),
        ),
      );
    const counts: JobCounts = { selected: rows.length };
    for (const deal of rows) {
      if (deal.shipByDate === null) continue;
      const outcome = await sendOncePerDay(ctx, {
        template: 'SHIPPING_OVERDUE_REMINDER',
        dealId: deal.id,
        userId: deal.brandId,
        data: {
          dealShortId: deal.shortId,
          dealTitle: deal.title ?? '',
          shipBy: formatIstDate(new Date(`${deal.shipByDate}T12:00:00Z`)),
        },
      });
      tally(counts, outcome);
    }
    return counts;
  },
};
