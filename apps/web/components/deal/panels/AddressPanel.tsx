'use client';

import { useState, type FormEvent } from 'react';
import {
  INDIAN_STATES_AND_UNION_TERRITORIES,
  SHIPPING_ADDRESS_CONSENT_TEXT,
  SHIPPING_ADDRESS_LABELS as LABELS,
  shippingAddressInputSchema,
  type DealDetail,
} from '@valueskins/shared';
import { useSaveAddress } from '@/lib/api/deals';
import { zodFieldErrors } from '@/lib/api/errors';
import { actionOf, reasonOf } from '@/lib/dealView';
import { Button } from '@/components/ui/Button';
import { Checkbox, describedBy, Field, Input, Select } from '@/components/ui/Field';
import { useDealAction } from '../useDealAction';

const EMPTY = {
  recipientName: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  pinCode: '',
  mobile: '',
};
type Key = keyof typeof EMPTY;

/**
 * The creator's address form. What is typed lives only in this component and is gone when it closes:
 * never in browser storage, the draft store or a log (docs/BARTER_PLAN.md section 8).
 */
function AddressForm({ deal, onDone }: { deal: DealDetail; onDone: (() => void) | null }) {
  const save = useSaveAddress(deal.id);
  const run = useDealAction(deal.id);
  const [values, setValues] = useState(EMPTY);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = shippingAddressInputSchema.safeParse({ ...values, consent });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    const done = await run(() => save.mutateAsync(parsed.data), {
      success: { title: 'Address saved', text: 'The brand can now ship the products.' },
    });
    save.reset();
    if (done) {
      setValues(EMPTY);
      setConsent(false);
      onDone?.();
    }
  }

  const bind = (key: Key) => ({
    id: `addr-${key}`,
    value: values[key],
    invalid: Boolean(errors[key]),
    'aria-describedby': describedBy(`addr-${key}`, false, errors[key]),
    onChange: (e: { target: { value: string } }) =>
      setValues((v) => ({ ...v, [key]: e.target.value })),
  });
  const field = (key: Key, autoComplete: string, extra: Record<string, unknown> = {}) => (
    <Field
      id={`addr-${key}`}
      label={LABELS[key]}
      optional={key === 'addressLine2'}
      error={errors[key]}
    >
      <Input autoComplete={autoComplete} {...extra} {...bind(key)} />
    </Field>
  );

  return (
    <form className="flex max-w-[640px] flex-col gap-4" onSubmit={submit} noValidate>
      {field('recipientName', 'name')}
      {field('addressLine1', 'address-line1')}
      {field('addressLine2', 'address-line2')}
      <div className="grid items-start gap-4 md:grid-cols-2">
        {field('city', 'address-level2')}
        <Field id="addr-state" label={LABELS.state} error={errors.state}>
          <Select autoComplete="address-level1" {...bind('state')}>
            <option value="">Choose one</option>
            {INDIAN_STATES_AND_UNION_TERRITORIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
        {field('pinCode', 'postal-code', { inputMode: 'numeric', maxLength: 6 })}
        <Field id="addr-mobile" label={LABELS.mobile} error={errors.mobile}>
          <span className="input-wrap">
            <span className="input-pre" aria-hidden="true">
              +91
            </span>
            <Input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              className="has-code"
              {...bind('mobile')}
            />
          </span>
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        <Checkbox
          label={SHIPPING_ADDRESS_CONSENT_TEXT}
          checked={consent}
          invalid={Boolean(errors.consent)}
          onChange={(e) => setConsent(e.target.checked)}
        />
        {errors.consent ? (
          <p className="field-error" role="alert">
            {errors.consent}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={save.isPending}>
          Save address
        </Button>
        {onDone ? (
          <Button variant="text" onClick={onDone}>
            Back
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** The creator's own view: the form until saved, then the masked address with Change. */
export function AddressPanel({ deal }: { deal: DealDetail }) {
  const enter = actionOf(deal, 'ENTER_ADDRESS');
  const change = actionOf(deal, 'CHANGE_ADDRESS');
  const [editing, setEditing] = useState(false);
  const masked = deal.shippingAddress?.masked;

  if (enter) {
    return enter.enabled ? (
      <AddressForm deal={deal} onDone={null} />
    ) : (
      <Button disabledReason={reasonOf(enter)}>Save address</Button>
    );
  }
  if (!change) return null;
  if (editing && change.enabled) {
    return (
      <>
        <p className="t-small c-ink-2">
          Enter the whole address again. For your safety we do not show the saved one.
        </p>
        <AddressForm deal={deal} onDone={() => setEditing(false)} />
      </>
    );
  }
  return (
    <>
      {masked ? (
        <div className="quote">
          Shipping address saved: {masked.recipientInitials}, {masked.city}, {masked.state}
        </div>
      ) : null}
      <div>
        <Button
          variant="secondary"
          disabledReason={reasonOf(change)}
          onClick={() => setEditing(true)}
        >
          Change
        </Button>
      </div>
    </>
  );
}
