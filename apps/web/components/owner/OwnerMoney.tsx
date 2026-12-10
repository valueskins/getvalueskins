'use client';

import { Money } from '@/components/ui/Money';
import { formatMonthYear } from '@/lib/format';

/** "Oct 2026" from an India Standard Time `YYYY-MM`. */
export function monthLabel(month: string): string {
  return formatMonthYear(`${month}-15T12:00:00+05:30`);
}

/** Shown in place of a Razorpay figure that could not be loaded, never ₹0.00 (SPEC 12a). */
export const RAZORPAY_UNAVAILABLE = 'Razorpay data could not be loaded';

/** A Razorpay fee or net amount; null means Razorpay data could not be loaded. */
export function RazorpayAmount({ paise }: { paise: number | null }) {
  return paise === null ? (
    <span className="owner-unavailable">{RAZORPAY_UNAVAILABLE}</span>
  ) : (
    <Money paise={paise} />
  );
}

/**
 * A deal's Razorpay fee or net (SPEC 12a): "None" while no fee was paid, and the unavailable line
 * when its Razorpay fee could not be loaded.
 */
export function DealRazorpayAmount({
  paise,
  unavailable,
}: {
  paise: number | null;
  unavailable: boolean;
}) {
  if (unavailable) return <span className="owner-unavailable">{RAZORPAY_UNAVAILABLE}</span>;
  return paise === null ? <span className="c-ink-3">None</span> : <Money paise={paise} />;
}

/**
 * Creator money on the owner dashboard (docs/DESIGN.md section 5.13): the amount in ink with a
 * small lime dot beside it, never a lime fill behind the number. The dot is the creator-money
 * class, so lime stays on that one class.
 */
export function CreatorMoney({ paise }: { paise: number }) {
  return (
    <span className="owner-creator">
      <span className="money-creator owner-creator-dot" aria-hidden="true" />
      <Money paise={paise} />
    </span>
  );
}
