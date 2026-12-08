'use client';

import { useState } from 'react';
import { SHIPMENT_REASON_MAX, shipmentNotReceivedSchema } from '@valueskins/shared';
import { zodFieldErrors } from '@/lib/api/errors';
import { Button } from '@/components/ui/Button';
import { describedBy, Field, Textarea } from '@/components/ui/Field';

/** What went wrong with a parcel. The other side and ValueSkins read it. */
export function ReasonForm({
  id,
  help,
  submitLabel,
  pending,
  onSend,
  onBack,
}: {
  id: string;
  help: string;
  submitLabel: string;
  pending: boolean;
  onSend: (reason: string) => Promise<unknown>;
  onBack: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    const parsed = shipmentNotReceivedSchema.safeParse({ reason });
    if (!parsed.success) {
      setError(zodFieldErrors(parsed.error.issues).reason ?? 'Say what went wrong.');
      return;
    }
    setError(null);
    await onSend(parsed.data.reason);
  };

  return (
    <>
      <Field
        id={id}
        label="What happened?"
        help={help}
        error={error}
        className="max-w-[600px]"
        aside={
          <span className="counter">
            {reason.length} / {SHIPMENT_REASON_MAX}
          </span>
        }
      >
        <Textarea
          id={id}
          maxLength={SHIPMENT_REASON_MAX}
          value={reason}
          invalid={Boolean(error)}
          aria-describedby={describedBy(id, true, error)}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void send()} loading={pending}>
          {submitLabel}
        </Button>
        <Button variant="text" onClick={onBack}>
          Back
        </Button>
      </div>
    </>
  );
}
