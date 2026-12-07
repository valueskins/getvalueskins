import { computeBarterBreakdown, formatInr } from '@valueskins/shared';
import { Money } from '@/components/ui/Money';
import { NO_MONEY_TEXT } from '@/components/deal/BarterTerms';

/** What the brand pays on a barter deal: the fee, plus the money for the creator if any. */
export function BarterBreakdown({ moneyPaise, gst }: { moneyPaise: number; gst: number }) {
  const b = computeBarterBreakdown(moneyPaise, gst);
  return (
    <div className="breakdown" aria-live="polite" aria-label="Payment breakdown">
      <div className="bd-row">
        <p className="t-small font-medium">ValueSkins fee</p>
        <p className="money money-s">{formatInr(b.commissionTotalPaise)}</p>
        <p className="t-small c-ink-2">
          {formatInr(b.commissionBasePaise)} + GST {formatInr(b.commissionGstPaise)}, paid by you
          through Razorpay after you confirm a creator
        </p>
      </div>
      <div className="bd-row">
        <p className="t-small font-medium">To the creator by UPI, after you approve</p>
        {b.finalPaise > 0 ? (
          <p>
            <Money paise={b.finalPaise} size="s" creator="final" />
          </p>
        ) : (
          <p className="t-small c-ink-2">{NO_MONEY_TEXT}</p>
        )}
      </div>
      <div className="bd-row bd-total">
        <p className="t-body font-semibold">Total</p>
        <p className="money money-m font-semibold">{formatInr(b.budgetPaise)}</p>
        <p className="t-small c-ink-2">
          {b.finalPaise > 0 ? 'The fee plus the money for the creator.' : 'The fee only.'}
        </p>
      </div>
    </div>
  );
}
