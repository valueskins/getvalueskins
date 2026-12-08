import type { AfterCommitTask, Deal } from '../deals/stateMachine.js';
import { emailOf } from '../email/recipients.js';
import { send } from '../email/send.js';
import type { Env } from '../env/index.js';
import { alertAdmin } from '../payments/alerts.js';

interface ReturnFacts {
  courierName: string;
  trackingId: string;
}

const base = (deal: Deal) => ({ dealShortId: deal.shortId, dealTitle: deal.title ?? '' });
const options = (deal: Deal, userId: string) => ({ dealId: deal.id, userId });
const parcel = (r: ReturnFacts) => ({ courierName: r.courierName, trackingId: r.trackingId });

/** Email 28 to the brand: the creator has sent the products back. */
export function returnRecordedTask(env: Env, record: ReturnFacts): AfterCommitTask {
  return async (deal) => {
    const to = await emailOf(deal.brandId);
    if (!to) return;
    await send(
      'RETURN_RECORDED',
      to,
      { ...base(deal), ...parcel(record) },
      env,
      options(deal, deal.brandId),
    );
  };
}

/** Email 29 to the creator: the brand has the products back. */
export function returnConfirmedTask(env: Env, completes: boolean): AfterCommitTask {
  return async (deal) => {
    if (!deal.creatorId) return;
    const to = await emailOf(deal.creatorId);
    if (!to) return;
    await send(
      'RETURN_CONFIRMED',
      to,
      { ...base(deal), completes },
      env,
      options(deal, deal.creatorId),
    );
  };
}

/** Email 30 to both parties, and alert A1 to the admin. */
export function returnNotReceivedTasks(
  env: Env,
  record: ReturnFacts,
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
        'RETURN_NOT_RECEIVED',
        address,
        { ...base(deal), ...parcel(record), reason },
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
        'Brand says the returned products did not come back',
        `Deal ${deal.shortId}: the brand says the products sent back with ${record.courierName} (tracking ID ${record.trackingId}) were not received as agreed. Reason: ${reason}. The deal has not moved and the creator can record a new return.`,
      );
    },
  ];
}
