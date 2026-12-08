'use client';

import { useState } from 'react';
import type { DealDetail, ReturnView } from '@valueskins/shared';
import { useConfirmReturn, useRecordReturn, useReturnNotReceived } from '@/lib/api/deals';
import { actionOf, at, reasonOf } from '@/lib/dealView';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { useDealAction } from '../useDealAction';
import { CourierForm } from './CourierForm';
import { ReasonForm } from './ReasonForm';
import { ShippingAddressCard } from './ShippingAddressCard';

function Parcel({ parcel }: { parcel: ReturnView }) {
  return (
    <div className="quote">
      Sent back with {parcel.courierName}, tracking ID{' '}
      <span className="t-mono">{parcel.trackingId}</span>.
    </div>
  );
}

/** The creator hands the products to the brand's courier and enters the tracking ID. */
export function RecordReturnPanel({ deal }: { deal: DealDetail }) {
  const action = actionOf(deal, 'RECORD_RETURN');
  const record = useRecordReturn(deal.id);
  const run = useDealAction(deal.id);
  const [open, setOpen] = useState(false);
  const latest = deal.returns?.at(-1);
  const brand = at(deal.brand.username);

  if (!action) return null;
  if (latest?.status === 'RETURNED') {
    return (
      <div>
        <Button variant="secondary" disabledReason={reasonOf(action)}>
          Enter return tracking
        </Button>
      </div>
    );
  }
  return (
    <>
      {latest?.status === 'NOT_RECEIVED' ? (
        <Callout
          tone="error"
          role="alert"
          title={`${brand} says the products did not come back: ${latest.disputeReason ?? ''}`}
        >
          <p>Check with the courier, then send them again and enter the new tracking ID.</p>
        </Callout>
      ) : null}
      {latest?.status === 'AWAITING_CONFIRMATION' ? <Parcel parcel={latest} /> : null}
      <p className="t-small c-ink-2">
        {brand} books a courier pickup from your address and pays for it.
      </p>
      {action.enabled && open ? (
        <CourierForm
          id="return"
          submitLabel="Send tracking"
          pending={record.isPending}
          onBack={() => setOpen(false)}
          onSend={async (input) => {
            const done = Boolean(
              await run(() => record.mutateAsync(input), {
                success: { title: 'Return recorded', text: `We emailed ${brand}.` },
              }),
            );
            if (done) setOpen(false);
            return done;
          }}
        />
      ) : (
        <div>
          <Button disabledReason={reasonOf(action)} onClick={() => setOpen(true)}>
            Enter return tracking
          </Button>
        </div>
      )}
    </>
  );
}

/** The brand books the pickup, then says whether the products came back. */
export function ConfirmReturnPanel({ deal }: { deal: DealDetail }) {
  const action = actionOf(deal, 'CONFIRM_RETURN');
  const confirm = useConfirmReturn(deal.id);
  const refuse = useReturnNotReceived(deal.id);
  const run = useDealAction(deal.id);
  const [problem, setProblem] = useState(false);
  const latest = deal.returns?.at(-1);
  const waiting = latest?.status === 'AWAITING_CONFIRMATION' ? latest : null;

  if (!action) return null;
  if (latest?.status === 'RETURNED') {
    return (
      <div>
        <Button variant="secondary" disabledReason={reasonOf(action)}>
          Products returned
        </Button>
      </div>
    );
  }
  return (
    <>
      <p className="t-small c-ink-2">
        Book a courier pickup from this address and pay for it. The creator enters the tracking ID.
      </p>
      <ShippingAddressCard deal={deal} label="Pick up from" />
      {waiting ? <Parcel parcel={waiting} /> : null}
      {!action.enabled || !waiting ? (
        <div>
          <Button disabledReason={reasonOf(action)}>Products returned</Button>
        </div>
      ) : problem ? (
        <ReasonForm
          id="return-problem"
          help="The creator and ValueSkins see this. Say what is missing, damaged or wrong."
          submitLabel="Send to the creator"
          pending={refuse.isPending}
          onBack={() => setProblem(false)}
          onSend={async (reason) => {
            const done = await run(() => refuse.mutateAsync({ id: waiting.id, reason }), {
              success: { title: 'We told the creator', text: 'They can record a new return.' },
            });
            if (done) setProblem(false);
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <Button
              loading={confirm.isPending}
              onClick={() =>
                void run(() => confirm.mutateAsync(waiting.id), {
                  success: { title: 'Return confirmed' },
                })
              }
            >
              Products returned
            </Button>
            <Button variant="secondary" onClick={() => setProblem(true)}>
              Not received back
            </Button>
          </div>
          <p className="t-small c-ink-2">
            Confirm only when you have the products. It cannot be undone.
          </p>
        </>
      )}
    </>
  );
}
