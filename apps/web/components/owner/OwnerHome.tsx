'use client';

import { useSearchParams } from 'next/navigation';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { OwnerDealsSection } from './OwnerDealsSection';
import { OwnerDownloadButton } from './OwnerDownloadButton';
import { OwnerFrame, useOwnerSessionExpiry } from './OwnerFrame';
import { OwnerFunnel } from './OwnerFunnel';
import { OwnerHealth } from './OwnerHealth';
import { OwnerInProgress } from './OwnerInProgress';
import { OwnerLeaderboards } from './OwnerLeaderboards';
import { OwnerCards, OwnerMonthTable, OwnerRevenueChart } from './OwnerMoney';
import { OwnerPeopleSection } from './OwnerPeopleSection';
import { OwnerRangePicker, rangeText } from './OwnerRangePicker';
import { OwnerSettlements } from './OwnerSettlements';
import { useOwnerSummary } from './ownerApi';
import { readOwnerRange, type OwnerRangeChoice } from './ownerRange';

/**
 * /owner (SPEC 12a): the date range, then the money numbers, the settlements, money in progress, platform health, the deal funnel, the leaderboards, every deal, and the creators and brands. The
 * range and the deal filters live in the page URL; the page renders inside a Suspense boundary
 * (app/owner/page.tsx) because it reads the search params.
 */
export function OwnerHome() {
  const params = useSearchParams();
  const choice: OwnerRangeChoice = readOwnerRange(params, new Date());
  return (
    <OwnerFrame>
      <h1 className="hm-h2">ValueSkins owner</h1>
      <div className="owner-section">
        <OwnerRangePicker
          key={`${choice.preset}:${choice.range?.from ?? ''}:${choice.range?.to ?? ''}`}
          choice={choice}
        />
        <p className="owner-range-text">{rangeText(choice.range)}</p>
      </div>
      <OwnerMoneySection choice={choice} />
      <OwnerSettlements />
      <OwnerInProgress />
      <OwnerHealth range={choice.range} />
      <OwnerFunnel range={choice.range} />
      <OwnerLeaderboards range={choice.range} />
      <OwnerDealsSection range={choice.range} />
      <OwnerPeopleSection range={choice.range} />
    </OwnerFrame>
  );
}

/** The money cards and the months (SPEC 12a). */
function OwnerMoneySection({ choice }: { choice: OwnerRangeChoice }) {
  const summary = useOwnerSummary(choice.range);
  useOwnerSessionExpiry(summary.error);
  const data = summary.data;
  return (
    <section className="owner-section" aria-labelledby="owner-money-heading">
      <div className="owner-section-head">
        <h2 id="owner-money-heading" className="hm-h3">
          Money
        </h2>
        <p className="hm-small">
          By the date the ValueSkins fee was paid. Dates in India Standard Time.
        </p>
      </div>
      {summary.isError ? (
        <LoadError
          title="We could not load the money numbers"
          error={summary.error}
          onRetry={() => void summary.refetch()}
        />
      ) : !data ? (
        <div
          className="owner-cards"
          role="status"
          aria-busy="true"
          aria-label="Loading the money numbers"
        >
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="owner-card">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-2 h-7 w-1/2" />
            </div>
          ))}
        </div>
      ) : data.cards.paidDeals === 0 ? (
        <p className="owner-panel owner-empty">No paid deals in this range yet</p>
      ) : (
        <>
          <OwnerCards cards={data.cards} />
          <div className="owner-section-head">
            <h3 className="hm-h3">Month by month</h3>
            <OwnerDownloadButton section="months" label="month by month" range={choice.range} />
          </div>
          <OwnerRevenueChart months={data.months} />
          <OwnerMonthTable months={data.months} />
        </>
      )}
    </section>
  );
}
