import { formatIstDate } from '@valueskins/shared';
import type { AfterCommitTask, Deal } from '../deals/stateMachine.js';
import { emailOf } from '../email/recipients.js';
import { send } from '../email/send.js';
import type { Env } from '../env/index.js';
import { alertAdmin } from '../payments/alerts.js';

interface ShipmentFacts {
  courierName: string;
  trackingId: string;
}

const base = (deal: Deal) => ({ dealShortId: deal.shortId, dealTitle: deal.title ?? '' });
const options = (deal: Deal, userId: string) => ({ dealId: deal.id, userId });
const parcel = (s: ShipmentFacts) => ({ courierName: s.courierName, trackingId: s.trackingId });

/** Email 24 to the creator. No address in it. */
export function shippedEmailTask(env: Env, shipment: ShipmentFacts): AfterCommitTask {
  return async (deal) => {
    if (!deal.creatorId) return;
    const to = await emailOf(deal.creatorId);
    if (!to) return;
    await send(
      'PRODUCTS_SHIPPED',
      to,
      { ...base(deal), ...parcel(shipment) },
      env,
      options(deal, deal.creatorId),
    );
  };
}

/** Email 25 to the brand, with the date the content is due. */
export function receivedEmailTask(env: Env, contentDueBy: string): AfterCommitTask {
  return async (deal) => {
    const to = await emailOf(deal.brandId);
    if (!to) return;
    await send(
      'PRODUCTS_RECEIVED',
      to,
      { ...base(deal), contentDueBy: formatIstDate(new Date(`${contentDueBy}T12:00:00Z`)) },
      env,
      options(deal, deal.brandId),
    );
  };
}

/** Email 26 to both parties, and alert A1 to the admin. */
export function notReceivedTasks(
  env: Env,
  shipment: ShipmentFacts,
  reason: string,
): AfterCommitTask[] {
  const toParty =
    (pick: (deal: Deal) => string | null): AfterCommitTask =>
    async (deal) => {
      const userId = pick(deal);
      if (!userId) return;
      const address = await emailOf(userId);
      if (!address) return;
      await send(
        'PRODUCTS_NOT_RECEIVED',
        address,
        { ...base(deal), ...parcel(shipment), reason },
        env,
        options(deal, userId),
      );
    };
  return [
    toParty((deal) => deal.brandId),
    toParty((deal) => deal.creatorId),
    async (deal) => {
      await alertAdmin(
        env,
        'Creator says the products did not arrive',
        `Deal ${deal.shortId}: the creator says the products sent with ${shipment.courierName} (tracking ID ${shipment.trackingId}) did not arrive as agreed. Reason: ${reason}. The deal has not moved and the brand can record a new shipment.`,
      );
    },
  ];
}
