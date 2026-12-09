'use client';

import type { OwnerSettlement } from '@valueskins/shared';
import { Badge } from '@/components/ui/Callout';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatDate } from '@/lib/format';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { RAZORPAY_UNAVAILABLE } from './OwnerMoney';
import { useOwnerSettlements } from './ownerApi';
import { InfoTip } from './ui/InfoTip';

/** Razorpay's settlement statuses in words; anything else is shown as Razorpay sent it. */
const STATUS: Record<string, { kind: 'ok' | 'wait' | 'error'; text: string }> = {
  processed: { kind: 'ok', text: 'Processed' },
  created: { kind: 'wait', text: 'Created' },
  failed: { kind: 'error', text: 'Failed' },
};

function SettlementStatus({ status }: { status: string }) {
  const known = STATUS[status];
  return <Badge kind={known?.kind ?? 'wait'}>{known?.text ?? status}</Badge>;
}

function Row({ s }: { s: OwnerSettlement }) {
  return (
    <tr>
      <td data-label="Date">{formatDate(s.createdAt)}</td>
      <td data-label="Amount" className="num">
        <Money paise={s.amountPaise} />
      </td>
      <td data-label="Fees" className="num">
        <Money paise={s.feesPaise} />
      </td>
      <td data-label="GST on fees" className="num">
        <Money paise={s.taxPaise} />
      </td>
      <td data-label="Status">
        <SettlementStatus status={s.status} />
      </td>
      <td data-label="Bank reference (UTR)">
        {s.utr ? (
          <span className="t-mono">{s.utr}</span>
        ) : (
          <span className="c-ink-3">None yet</span>
        )}
      </td>
    </tr>
  );
}

/**
 * The latest 10 Razorpay settlements to the bank account (SPEC 12a). A settlement covers many
 * payments, so the range and hidden deals do not apply to it.
 */
export function OwnerSettlements() {
  const query = useOwnerSettlements();
  useOwnerSessionExpiry(query.error);
  const list = query.data?.settlements;

  return (
    <section className="owner-section" aria-labelledby="owner-settlements-heading">
      <div className="owner-section-head">
        <h2 id="owner-settlements-heading" className="hm-h3 owner-heading-tip">
          Settlements
          <InfoTip label="Settlements">All deal types</InfoTip>
        </h2>
        <p className="hm-small">
          The latest 10 transfers from Razorpay to the bank account. A transfer covers many
          payments, so the date range and hidden deals do not apply.
        </p>
      </div>
      {query.isError ? (
        <LoadError
          title="We could not load the settlements"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : !query.data ? (
        <div
          className="owner-panel"
          role="status"
          aria-busy="true"
          aria-label="Loading the settlements"
        >
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="mt-3 h-5 w-1/2" />
        </div>
      ) : list === null ? (
        <p className="owner-panel owner-empty">{RAZORPAY_UNAVAILABLE}</p>
      ) : !list || list.length === 0 ? (
        <p className="owner-panel owner-empty">No settlements yet</p>
      ) : (
        <div className="dt-wrap" tabIndex={0} role="region" aria-label="Settlements table">
          <table className="dt dt-stack">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Amount</th>
                <th scope="col">Fees</th>
                <th scope="col">GST on fees</th>
                <th scope="col">Status</th>
                <th scope="col">Bank reference (UTR)</th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <Row key={s.id} s={s} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
