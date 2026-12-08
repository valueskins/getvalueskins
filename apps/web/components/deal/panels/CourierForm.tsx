'use client';

import { useState, type FormEvent } from 'react';
import { shipmentRecordSchema, type ShipmentRecordInput } from '@valueskins/shared';
import { zodFieldErrors } from '@/lib/api/errors';
import { Button } from '@/components/ui/Button';
import { describedBy, Field, Input } from '@/components/ui/Field';

/** The courier name and tracking ID of a parcel, going out or coming back. */
export function CourierForm({
  id,
  submitLabel,
  pending,
  onSend,
  onBack,
}: {
  id: string;
  submitLabel: string;
  pending: boolean;
  onSend: (input: ShipmentRecordInput) => Promise<boolean>;
  onBack?: () => void;
}) {
  const [courierName, setCourier] = useState('');
  const [trackingId, setTracking] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = shipmentRecordSchema.safeParse({ courierName, trackingId });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    if (await onSend(parsed.data)) {
      setCourier('');
      setTracking('');
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <div className="grid max-w-[640px] items-start gap-4 md:grid-cols-2">
        <Field id={`${id}-courier`} label="Courier name" error={errors.courierName}>
          <Input
            id={`${id}-courier`}
            autoComplete="off"
            value={courierName}
            invalid={Boolean(errors.courierName)}
            aria-describedby={describedBy(`${id}-courier`, false, errors.courierName)}
            onChange={(e) => setCourier(e.target.value)}
          />
        </Field>
        <Field id={`${id}-tracking`} label="Tracking ID" error={errors.trackingId}>
          <Input
            id={`${id}-tracking`}
            mono
            autoComplete="off"
            value={trackingId}
            invalid={Boolean(errors.trackingId)}
            aria-describedby={describedBy(`${id}-tracking`, false, errors.trackingId)}
            onChange={(e) => setTracking(e.target.value)}
          />
        </Field>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={pending}>
          {submitLabel}
        </Button>
        {onBack ? (
          <Button variant="text" onClick={onBack}>
            Back
          </Button>
        ) : null}
      </div>
    </form>
  );
}
