'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/errors';
import { ownerKeys, useOwnerHiddenDeals } from './ownerApi';
import type { OwnerHiddenDeal } from '@valueskins/shared';

function HiddenRow({ deal }: { deal: OwnerHiddenDeal }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function showAgain() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/owner/deals/${deal.id}/unhide`);
      // The deal counts again everywhere on the page.
      await Promise.all([
        client.invalidateQueries({ queryKey: ownerKeys.hidden }),
        client.invalidateQueries({ queryKey: ownerKeys.summaries }),
      ]);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <li className="owner-hidden-row">
      <div className="min-w-0">
        <p className="owner-hidden-title">{deal.title}</p>
        <p className="hm-small">
          <span className="owner-mono">{deal.shortId}</span> · @{deal.brandUsername}
        </p>
        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <Button
        variant="secondary"
        size="sm"
        loading={busy}
        onClick={() => void showAgain()}
        aria-label={`Show ${deal.shortId} again`}
      >
        Show again
      </Button>
    </li>
  );
}

/**
 * The deals hidden from the owner page (SPEC 12a), the most recently hidden first. They count in
 * none of the owner numbers until shown again.
 */
export function OwnerHiddenDeals() {
  const list = useOwnerHiddenDeals();
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className="owner-section" aria-labelledby="owner-hidden-heading">
      <div className="owner-section-head">
        <h2 id="owner-hidden-heading" className="hm-h3">
          Hidden deals
        </h2>
        <p className="hm-small">Hidden deals count in none of the numbers on this page.</p>
      </div>
      {list.isError ? (
        <LoadError
          title="We could not load the hidden deals"
          error={list.error}
          onRetry={() => void list.refetch()}
        />
      ) : list.isPending ? (
        <div className="owner-panel" aria-busy="true" aria-label="Loading hidden deals">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="mt-2 h-4 w-1/3" />
        </div>
      ) : items.length === 0 ? (
        <p className="owner-panel hm-small">No hidden deals.</p>
      ) : (
        <>
          <ul className="owner-panel owner-hidden-list">
            {items.map((deal) => (
              <HiddenRow key={deal.id} deal={deal} />
            ))}
          </ul>
          {list.hasNextPage ? (
            <Button
              variant="secondary"
              size="sm"
              loading={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              Show more
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}
