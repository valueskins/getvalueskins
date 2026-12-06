'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import type { OwnerDateRange } from '@valueskins/shared';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { OwnerDealDetails } from './OwnerDealPage';
import { OwnerDealsSection } from './OwnerDealsSection';
import { OwnerDownloadButton } from './OwnerDownloadButton';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { OwnerFunnel } from './OwnerFunnel';
import { OwnerHealth } from './OwnerHealth';
import { OwnerInProgress } from './OwnerInProgress';
import { OwnerCards, OwnerMonthTable, OwnerRevenueChart } from './OwnerMoney';
import { OwnerPeopleSection } from './OwnerPeopleSection';
import { OwnerSettlements } from './OwnerSettlements';
import { OwnerTab } from './OwnerTab';
import { useOwnerSummary } from './ownerApi';
import { DetailsDrawer } from './ui/DetailsDrawer';

/** The six tabs of /owner (SPEC 12a). Each one reads the range from the page URL. */

export function OverviewTab() {
  return <OwnerTab title="Overview">{(range) => <OwnerMoneySection range={range} />}</OwnerTab>;
}

export function MoneyTab() {
  return (
    <OwnerTab title="Money">
      {() => (
        <>
          <OwnerSettlements />
          <OwnerInProgress />
        </>
      )}
    </OwnerTab>
  );
}

export function DealsTab() {
  const params = useParams<{ id?: string[] }>();
  const id = params?.id?.[0];
  const router = useRouter();
  const search = useSearchParams();
  const closeTo = () => {
    const qs = search?.toString();
    router.replace(qs ? `/owner/deals?${qs}` : '/owner/deals');
  };
  return (
    <>
      <OwnerTab title="Deals">
        {(range) => (
          <>
            <OwnerFunnel range={range} />
            <OwnerDealsSection range={range} />
          </>
        )}
      </OwnerTab>
      {id ? (
        <DetailsDrawer title="Deal" onClose={closeTo}>
          <OwnerDealDetails id={id} />
        </DetailsDrawer>
      ) : null}
    </>
  );
}

export function CreatorsTab() {
  return (
    <OwnerTab title="Creators">
      {(range) => <OwnerPeopleSection which="creators" range={range} />}
    </OwnerTab>
  );
}

export function BrandsTab() {
  return (
    <OwnerTab title="Brands">
      {(range) => <OwnerPeopleSection which="brands" range={range} />}
    </OwnerTab>
  );
}

export function HealthTab() {
  return <OwnerTab title="Health">{(range) => <OwnerHealth range={range} />}</OwnerTab>;
}

/** The Overview tab: the money cards and the months (SPEC 12a). */
function OwnerMoneySection({ range }: { range: OwnerDateRange | null }) {
  const summary = useOwnerSummary(range);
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
            <OwnerDownloadButton section="months" label="month by month" range={range} />
          </div>
          <OwnerRevenueChart months={data.months} />
          <OwnerMonthTable months={data.months} />
        </>
      )}
    </section>
  );
}
