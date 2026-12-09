'use client';

import Link from 'next/link';
import { LoadError } from '@/components/ui/LoadError';
import { Icon } from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/Skeleton';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { useOwnerAttention, useOwnerKind } from './ownerApi';
import { needsYouHref, needsYouIcon, needsYouText } from './ownerNeeds';
import { AllClear } from './ui/AllClear';
import { InfoTip } from './ui/InfoTip';

/** The "Needs you" panel (SPEC 12a): one row for each thing that needs the owner right now. */
export function OwnerNeedsYou() {
  const kind = useOwnerKind();
  const query = useOwnerAttention();
  useOwnerSessionExpiry(query.error);
  return (
    <section className="owner-needs" aria-labelledby="owner-needs-heading">
      <h2 id="owner-needs-heading" className="owner-chart-title">
        Needs you
        <InfoTip label="Needs you">
          Right now, so the date range does not apply. Open disputes, failed payments, payments
          marked not received, failed emails, Razorpay events with a problem, and the barter deals
          that are late.
        </InfoTip>
      </h2>
      {query.isError ? (
        <LoadError
          title="We could not load what needs you"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : !query.data ? (
        <div role="status" aria-busy="true" aria-label="Loading what needs you">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="mt-3 h-5 w-5/6" />
          <Skeleton className="mt-3 h-5 w-2/3" />
        </div>
      ) : query.data.items.length === 0 ? (
        <AllClear>All clear. Nothing needs you right now.</AllClear>
      ) : (
        <ul className="owner-needs-list">
          {query.data.items.map((item) => {
            const text = needsYouText(item);
            return (
              <li key={`${item.type}:${item.group ?? ''}`} className="owner-needs-row">
                <Icon name={needsYouIcon(item)} size={20} className="owner-needs-icon" />
                <span className="owner-needs-text">{text}</span>
                <Link
                  href={needsYouHref(item, kind)}
                  className="owner-needs-link"
                  aria-label={`View: ${text}`}
                >
                  View
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
