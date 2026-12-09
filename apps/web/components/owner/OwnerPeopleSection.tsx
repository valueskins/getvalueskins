'use client';

import type { OwnerDateRange } from '@valueskins/shared';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { OwnerBrandsList, OwnerCreatorsList } from './OwnerPeopleLists';
import {
  OwnerBrandsSummary,
  OwnerCreatorsSummary,
  OwnerSignupChart,
  OwnerSignupTable,
} from './OwnerPeopleSummary';
import { useOwnerUsersSummary } from './ownerApi';
import { InfoTip } from './ui/InfoTip';

/**
 * The Creators tab and the Brands tab of /owner (SPEC 12a): totals and breakdowns, then the list
 * of every creator or every brand. Sign-ups by month sit on the Creators tab. The range is on the sign-up date here.
 */
export function OwnerPeopleSection({
  which,
  range,
}: {
  which: 'creators' | 'brands';
  range: OwnerDateRange | null;
}) {
  const summary = useOwnerUsersSummary(range);
  useOwnerSessionExpiry(summary.error);
  const data = summary.data;
  return (
    <section className="owner-section" aria-labelledby="owner-people-heading">
      <div className="owner-section-head">
        <h2 id="owner-people-heading" className="hm-h3 owner-heading-tip">
          {which === 'creators' ? 'Creators' : 'Brands'}
          <InfoTip label="Sign-ups and totals">All deal types</InfoTip>
        </h2>
        <p className="hm-small">
          By the date people signed up. Dates in India Standard Time. Money leaves out hidden deals.
        </p>
      </div>
      {summary.isError ? (
        <LoadError
          title="We could not load the creator and brand numbers"
          error={summary.error}
          onRetry={() => void summary.refetch()}
        />
      ) : !data ? (
        <div
          className="owner-cards"
          role="status"
          aria-busy="true"
          aria-label="Loading the creator and brand numbers"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="owner-card">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-2 h-7 w-1/2" />
            </div>
          ))}
        </div>
      ) : (
        <>
          {which === 'creators' ? (
            <OwnerCreatorsSummary creators={data.creators} />
          ) : (
            <OwnerBrandsSummary brands={data.brands} />
          )}
          {which === 'creators' ? (
            <div className="owner-people">
              <h3 className="hm-h3">Sign-ups month by month</h3>
              {data.months.length === 0 ? (
                <p className="owner-panel owner-empty">No sign-ups in this range yet</p>
              ) : (
                <>
                  <OwnerSignupChart months={data.months} />
                  <OwnerSignupTable months={data.months} />
                </>
              )}
            </div>
          ) : null}
        </>
      )}
      {which === 'creators' ? (
        <OwnerCreatorsList range={range} />
      ) : (
        <OwnerBrandsList range={range} />
      )}
    </section>
  );
}
