'use client';

import {
  computeBarterBreakdown,
  COURIER_NAME_MAX,
  formatInr,
  MAX_PRODUCT_LINES,
  PRODUCT_DISPOSITION_LABELS,
  PRODUCT_DISPOSITIONS,
  PRODUCT_NAME_MAX,
} from '@valueskins/shared';
import { groupRupees, type DraftFields, type DraftProductLine } from '@/lib/draftStore';
import { Button } from '@/components/ui/Button';
import { describedBy, Field, Input, MoneyInput } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/components/ui/cx';

type Setter = <K extends keyof DraftFields>(key: K, value: DraftFields[K]) => void;
interface Props {
  f: DraftFields;
  set: Setter;
  errors: Record<string, string>;
}

const digits = (value: string, length: number) =>
  value.replace(/\D/g, '').replace(/^0+/, '').slice(0, length);

/** The optional money for the creator. The fee is paid on top, so the creator gets all of it. */
export function MoneyField({ f, set, errors, gst }: Props & { gst: number }) {
  const fee = computeBarterBreakdown(0, gst).commissionTotalPaise;
  const help = `Optional, in whole rupees. You pay the ValueSkins fee ${formatInr(fee)} plus this amount.`;
  return (
    <Field
      id="f-money"
      label="Money for the creator"
      optional
      help={help}
      error={errors.moneyRupees}
      className="max-w-[420px]"
    >
      <MoneyInput
        id="f-money"
        inputMode="numeric"
        autoComplete="off"
        value={groupRupees(f.money)}
        invalid={Boolean(errors.moneyRupees)}
        aria-describedby={describedBy('f-money', true, errors.moneyRupees)}
        onChange={(e) => set('money', digits(e.target.value, 11))}
      />
    </Field>
  );
}

function ProductLines({ f, set, errors }: Props) {
  const lines = f.products;
  const change = (index: number, patch: Partial<DraftProductLine>) =>
    set(
      'products',
      lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    );
  return (
    <div className="flex flex-col gap-4">
      {lines.map((line, i) => {
        const nameId = `f-product-${i}-name`;
        const quantityId = `f-product-${i}-quantity`;
        const nameError = errors[`products.${i}.name`] ?? (i === 0 ? errors.products : undefined);
        const quantityError = errors[`products.${i}.quantity`];
        return (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_88px_44px] items-start gap-3">
            <Field id={nameId} label={`Product ${i + 1}`} error={nameError}>
              <Input
                id={nameId}
                maxLength={PRODUCT_NAME_MAX}
                value={line.name}
                invalid={Boolean(nameError)}
                aria-describedby={describedBy(nameId, false, nameError)}
                onChange={(e) => change(i, { name: e.target.value })}
              />
            </Field>
            <Field id={quantityId} label="Quantity" error={quantityError}>
              <Input
                id={quantityId}
                inputMode="numeric"
                autoComplete="off"
                value={line.quantity}
                invalid={Boolean(quantityError)}
                aria-label={`Quantity of product ${i + 1}`}
                aria-describedby={describedBy(quantityId, false, quantityError)}
                onChange={(e) => change(i, { quantity: digits(e.target.value, 3) })}
                onBlur={() => (line.quantity ? undefined : change(i, { quantity: '1' }))}
              />
            </Field>
            <Button
              variant="ghost"
              iconOnly
              className="mt-8"
              aria-label={`Remove product ${i + 1}`}
              disabled={lines.length === 1}
              onClick={() =>
                set(
                  'products',
                  lines.filter((_, other) => other !== i),
                )
              }
            >
              <Icon name="trash" />
            </Button>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          disabled={lines.length >= MAX_PRODUCT_LINES}
          onClick={() => set('products', [...lines, { name: '', quantity: '1' }])}
        >
          <Icon name="plus" />
          Add a product
        </Button>
        <p className="t-small c-ink-3">Up to {MAX_PRODUCT_LINES} products</p>
      </div>
    </div>
  );
}

/** What is sent and how (docs/BARTER_PLAN.md section 2, products shipped). */
export function ProductFields({ f, set, errors }: Props) {
  const dispositionError = errors.productDisposition;
  return (
    <div className="flex flex-col gap-5">
      <ProductLines f={f} set={set} errors={errors} />
      <Field
        id="f-value"
        label="Total retail price"
        help="The printed maximum retail price of everything you send, in whole rupees. Creators see it. It is not money you pay."
        error={errors.productValueRupees}
        className="max-w-[420px]"
      >
        <MoneyInput
          id="f-value"
          inputMode="numeric"
          autoComplete="off"
          value={groupRupees(f.productValue)}
          invalid={Boolean(errors.productValueRupees)}
          aria-describedby={describedBy('f-value', true, errors.productValueRupees)}
          onChange={(e) => set('productValue', digits(e.target.value, 11))}
        />
      </Field>
      <fieldset
        id="f-disposition"
        className="m-0 border-0 p-0"
        aria-describedby={dispositionError ? 'f-disposition-error' : undefined}
      >
        <legend className="field-label p-0">Keep or return</legend>
        <div className="fchips mt-2">
          {PRODUCT_DISPOSITIONS.map((value) => (
            <button
              key={value}
              type="button"
              className={cx('fchip', f.productDisposition === value && 'is-active')}
              aria-pressed={f.productDisposition === value}
              onClick={() => set('productDisposition', value)}
            >
              {PRODUCT_DISPOSITION_LABELS[value]}
            </button>
          ))}
        </div>
        {dispositionError ? (
          <p id="f-disposition-error" className="field-error">
            <Icon name="warningCircle" size={16} />
            {dispositionError}
          </p>
        ) : null}
      </fieldset>
      <Field
        id="f-courier"
        label="Courier partner"
        help="Who carries the parcel, for example Delhivery."
        error={errors.courierPartner}
        className="max-w-[420px]"
      >
        <Input
          id="f-courier"
          maxLength={COURIER_NAME_MAX}
          value={f.courierPartner}
          invalid={Boolean(errors.courierPartner)}
          aria-describedby={describedBy('f-courier', true, errors.courierPartner)}
          onChange={(e) => set('courierPartner', e.target.value)}
        />
      </Field>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <Field
          id="f-ship"
          label="Ship within (days)"
          help="1 to 15 days after the creator gives you their address."
          error={errors.shipWithinDays}
        >
          <Input
            id="f-ship"
            inputMode="numeric"
            autoComplete="off"
            value={f.shipWithinDays}
            invalid={Boolean(errors.shipWithinDays)}
            aria-describedby={describedBy('f-ship', true, errors.shipWithinDays)}
            onChange={(e) => set('shipWithinDays', digits(e.target.value, 2))}
          />
        </Field>
        <Field
          id="f-content-days"
          label="Content due (days)"
          help="1 to 30 days after the creator receives the products."
          error={errors.contentDueDays}
        >
          <Input
            id="f-content-days"
            inputMode="numeric"
            autoComplete="off"
            value={f.contentDueDays}
            invalid={Boolean(errors.contentDueDays)}
            aria-describedby={describedBy('f-content-days', true, errors.contentDueDays)}
            onChange={(e) => set('contentDueDays', digits(e.target.value, 2))}
          />
        </Field>
      </div>
    </div>
  );
}
