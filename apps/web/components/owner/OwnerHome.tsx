'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api/client';
import { errorText } from '@/lib/api/errors';
import { useOwnerSummary } from './ownerApi';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { OwnerHeader } from './OwnerHeader';
import { OwnerHiddenDeals } from './OwnerHiddenDeals';
import { OwnerCards, OwnerMonthTable, OwnerRevenueChart } from './OwnerMoney';
import { OwnerRangePicker, rangeText } from './OwnerRangePicker';
import { readOwnerRange, type OwnerRangeChoice } from './ownerRange';
import { ownerSessionKey, useOwnerSession } from './useOwnerSession';

/**
 * /owner (SPEC 12a). Only the owner session opens it: without one, or once it has run out, the
 * page goes to /owner/login. The date range lives in the page URL; it must render inside a
 * Suspense boundary (app/owner/page.tsx) because it reads the search params.
 */
export function OwnerHome() {
  const session = useOwnerSession();
  const router = useRouter();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loggedOut = session.data === false;
  useEffect(() => {
    if (loggedOut) router.replace('/owner/login');
  }, [loggedOut, router]);

  async function logOut() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/owner/logout');
      client.setQueryData(ownerSessionKey, false);
      router.replace('/owner/login');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  if (session.isError) {
    return (
      <>
        <OwnerHeader />
        <main id="main" className="mx-auto max-w-[720px] px-4 pb-[88px] pt-10 md:pt-16">
          <LoadError
            title="We could not load the owner page"
            error={session.error}
            onRetry={() => void session.refetch()}
          />
        </main>
      </>
    );
  }

  if (session.data !== true) {
    return (
      <>
        <OwnerHeader />
        <main
          id="main"
          className="mx-auto flex max-w-[720px] flex-col gap-3 px-4 pb-[88px] pt-10 md:pt-16"
          aria-busy="true"
          aria-label="Loading"
        >
          <Skeleton className="h-10 w-64 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </main>
      </>
    );
  }

  return (
    <>
      <OwnerHeader
        action={
          <Button size="sm" loading={busy} onClick={() => void logOut()}>
            Log out
          </Button>
        }
      />
      <main id="main" className="owner-main">
        <h1 className="hm-h2">ValueSkins owner</h1>
        {error ? (
          <Callout tone="error" title="We could not log you out" role="alert">
            <p>{error}</p>
          </Callout>
        ) : null}
        <OwnerMoneySection />
        <OwnerHiddenDeals />
      </main>
    </>
  );
}

/** The date range, the money cards and the months (SPEC 12a). */
function OwnerMoneySection() {
  const params = useSearchParams();
  const choice: OwnerRangeChoice = readOwnerRange(params, new Date());
  const summary = useOwnerSummary(choice.range);
  const client = useQueryClient();

  // The owner session ran out while the page was open: the session check sends the owner to log in.
  const expired = summary.error instanceof ApiError && summary.error.status === 401;
  useEffect(() => {
    if (expired) client.setQueryData(ownerSessionKey, false);
  }, [expired, client]);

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
      <OwnerRangePicker
        key={`${choice.preset}:${choice.range?.from ?? ''}:${choice.range?.to ?? ''}`}
        choice={choice}
      />
      <p className="owner-range-text">{rangeText(choice.range)}</p>
      {summary.isError ? (
        <LoadError
          title="We could not load the money numbers"
          error={summary.error}
          onRetry={() => void summary.refetch()}
        />
      ) : !data ? (
        <div className="owner-cards" aria-busy="true" aria-label="Loading the money numbers">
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
          </div>
          <OwnerRevenueChart months={data.months} />
          <OwnerMonthTable months={data.months} />
        </>
      )}
    </section>
  );
}
