'use client';

import { type OwnerDateRange, type OwnerDealRow } from '@valueskins/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { StatusBadge } from '@/components/deal/StatusBadge';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { at } from '@/lib/dealView';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { useOwnerDeals, useOwnerKind } from './ownerApi';
import { OWNER_KIND_SHORT, ownerDealHref, ownerTabHref } from './ownerRange';
import { DataTable, type DataColumn } from './ui/DataTable';

/** How many deals the Overview shows (SPEC 12a). */
export const OWNER_LATEST_DEALS = 5;

const amount = (paise: number | null) =>
  paise === null ? <span className="c-ink-3">Not set</span> : <Money paise={paise} />;

const COLUMNS: DataColumn<OwnerDealRow>[] = [
  {
    key: 'deal',
    header: 'Deal',
    render: (deal) => (
      <div className="owner-cell-lines">
        <span>{deal.title ?? 'Untitled draft'}</span>
        <span className="c-ink-3 t-small t-mono">{deal.shortId}</span>
      </div>
    ),
  },
  {
    key: 'type',
    header: 'Type',
    render: (deal) => <span className="owner-kind-badge">{OWNER_KIND_SHORT[deal.kind]}</span>,
  },
  {
    key: 'people',
    header: 'Brand to creator',
    render: (deal) => (
      <span>
        {at(deal.brand.username)} <span aria-hidden="true">→</span>
        <span className="sr-only"> to </span>{' '}
        {deal.creator ? (
          at(deal.creator.username)
        ) : (
          <span className="c-ink-3">Not confirmed yet</span>
        )}
      </span>
    ),
  },
  { key: 'status', header: 'Status', render: (deal) => <StatusBadge status={deal.status} /> },
  {
    key: 'value',
    header: 'Deal value',
    numeric: true,
    render: (deal) => amount(deal.budgetPaise),
  },
  {
    key: 'fee',
    header: 'ValueSkins fee',
    numeric: true,
    render: (deal) => amount(deal.commissionBasePaise),
  },
];

/** The 5 newest deals for the range and deal type, with a link to all of them (SPEC 12a). */
export function OwnerLatestDeals({ range }: { range: OwnerDateRange | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const kind = useOwnerKind();
  const list = useOwnerDeals({ range, kind, status: '', q: '', showHidden: false }, null);
  useOwnerSessionExpiry(list.error);
  return (
    <section className="owner-section" aria-labelledby="owner-latest-heading">
      <div className="owner-section-head">
        <h2 id="owner-latest-heading" className="hm-h3">
          Latest deals
        </h2>
        <Link href={ownerTabHref('/owner/deals', params)} className="owner-view-all">
          View all
        </Link>
      </div>
      {list.isError ? (
        <LoadError
          title="We could not load the latest deals"
          error={list.error}
          onRetry={() => void list.refetch()}
        />
      ) : !list.data ? (
        <div
          className="owner-panel"
          role="status"
          aria-busy="true"
          aria-label="Loading the latest deals"
        >
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="mt-3 h-5 w-1/2" />
          <Skeleton className="mt-3 h-5 w-3/4" />
        </div>
      ) : (
        <DataTable
          caption="Latest deals"
          columns={COLUMNS}
          rows={list.data.items.slice(0, OWNER_LATEST_DEALS)}
          rowKey={(deal) => deal.id}
          rowLabel={(deal) => `Open deal ${deal.shortId}`}
          onRowClick={(deal) => router.push(ownerDealHref(deal.id, params))}
          emptyText="No deals in this range yet"
        />
      )}
    </section>
  );
}
