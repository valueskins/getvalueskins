'use client';

import type { DealDetail } from '@valueskins/shared';
import { useRecordShipment } from '@/lib/api/deals';
import { actionOf, at, reasonOf } from '@/lib/dealView';
import { longDate } from '@/lib/deadlines';
import { Button } from '@/components/ui/Button';
import { Badge, Callout } from '@/components/ui/Callout';
import { useDealAction } from '../useDealAction';
import { CourierForm } from './CourierForm';
import { ShippingAddressCard } from './ShippingAddressCard';

/** The brand sends the products: the address, the date to ship by, and "Mark as shipped". */
export function ShipPanel({ deal }: { deal: DealDetail }) {
  const action = actionOf(deal, 'SHIP_PRODUCTS');
  const record = useRecordShipment(deal.id);
  const run = useDealAction(deal.id);
  const latest = deal.shipments?.at(-1);
  const creator = deal.creator ? at(deal.creator.username) : 'The creator';

  return (
    <>
      {latest?.status === 'NOT_RECEIVED' ? (
        <Callout
          tone="error"
          role="alert"
          title={`${creator} reported a problem: ${latest.disputeReason ?? ''}`}
        >
          <p>Check with your courier, send the products again and record the new tracking ID.</p>
        </Callout>
      ) : null}
      {deal.shipByDate ? (
        <p className="t-small flex flex-wrap items-center gap-2">
          Ship by {longDate(deal.shipByDate)}, 11:59 pm IST
          {deal.shippingOverdue ? <Badge kind="error">Shipping overdue</Badge> : null}
        </p>
      ) : null}
      {deal.shippingAddress?.entered ? <ShippingAddressCard deal={deal} /> : null}
      {action?.enabled ? (
        <CourierForm
          id="ship"
          submitLabel="Mark as shipped"
          pending={record.isPending}
          onSend={async (input) =>
            Boolean(
              await run(() => record.mutateAsync(input), {
                success: { title: 'Shipment recorded', text: `We emailed ${creator}.` },
              }),
            )
          }
        />
      ) : action ? (
        <div>
          <Button disabledReason={reasonOf(action)}>Mark as shipped</Button>
        </div>
      ) : null}
    </>
  );
}
