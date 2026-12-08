'use client';

import { useState } from 'react';
import type { DealDetail } from '@valueskins/shared';
import { useReceiveShipment, useShipmentNotReceived } from '@/lib/api/deals';
import { actionOf, reasonOf } from '@/lib/dealView';
import { Button } from '@/components/ui/Button';
import { useDealAction } from '../useDealAction';
import { ReasonForm } from './ReasonForm';

/** The creator says the products arrived, or what went wrong. */
export function ProductsReceivedPanel({ deal }: { deal: DealDetail }) {
  const action = actionOf(deal, 'CONFIRM_PRODUCTS_RECEIVED');
  const receive = useReceiveShipment(deal.id);
  const refuse = useShipmentNotReceived(deal.id);
  const run = useDealAction(deal.id);
  const [problem, setProblem] = useState(false);
  const shipment = deal.shipments?.at(-1);

  if (!action) return null;
  if (!action.enabled || !shipment) {
    return (
      <div>
        <Button disabledReason={reasonOf(action)}>I received the products</Button>
      </div>
    );
  }
  return (
    <>
      <div className="quote">
        Sent with {shipment.courierName}, tracking ID{' '}
        <span className="t-mono">{shipment.trackingId}</span>.
      </div>
      {problem ? (
        <ReasonForm
          id="parcel-problem"
          help="The brand and ValueSkins see this. Say what is missing, damaged or wrong."
          submitLabel="Send to the brand"
          pending={refuse.isPending}
          onBack={() => setProblem(false)}
          onSend={async (reason) => {
            const done = await run(() => refuse.mutateAsync({ id: shipment.id, reason }), {
              success: { title: 'We told the brand', text: 'They can send the products again.' },
            });
            if (done) setProblem(false);
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <Button
              loading={receive.isPending}
              onClick={() =>
                void run(() => receive.mutateAsync(shipment.id), {
                  success: { title: 'Products received', text: 'Your content date is now set.' },
                })
              }
            >
              I received the products
            </Button>
            <Button variant="secondary" onClick={() => setProblem(true)}>
              Not received or a problem
            </Button>
          </div>
          <p className="t-small c-ink-2">
            Confirm only when you have the products. It starts your content date and cannot be
            undone.
          </p>
        </>
      )}
    </>
  );
}
