'use client';

import {
  DEAL_STATUSES,
  type DealStatus,
  type OwnerDateRange,
  type OwnerDealRow,
} from '@valueskins/shared';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Pager, useCursorPages } from '@/components/admin/Pager';
import { StatusBadge } from '@/components/deal/StatusBadge';
import { Checkbox, Field, Input, Select } from '@/components/ui/Field';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { STATUS_LABEL } from '@/lib/dealStatus';
import { at } from '@/lib/dealView';
import { formatCount, formatDate } from '@/lib/format';
import { OwnerDownloadButton } from './OwnerDownloadButton';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { CreatorMoney } from './OwnerMoney';
import { useOwnerDeals, useOwnerKind, type OwnerDealFilter } from './ownerApi';
import { OWNER_KIND_SHORT, ownerDealHref, ownerFilterHref } from './ownerRange';
import { DataTable, type DataColumn } from './ui/DataTable';
import { InfoTip } from './ui/InfoTip';

const SEARCH_MAX = 30;
const DEBOUNCE_MS = 300;

function isStatus(value: string | null | undefined): value is DealStatus {
  return Boolean(value) && (DEAL_STATUSES as readonly string[]).includes(value!);
}

/** What the search sends: no surrounding spaces, no leading @, at most 30 characters. */
function cleanSearch(value: string): string {
  return value.trim().replace(/^@/, '').trim().slice(0, SEARCH_MAX);
}

/** A money cell: the amount, or a plain word while it is not set. */
function amount(paise: number | null) {
  return paise === null ? <span className="c-ink-3">Not set</span> : <Money paise={paise} />;
}

/**
 * The creator amount of a row (SPEC 12a): with the small lime dot, or in grey words for a barter
 * deal with no money ("Products only", "Visit only").
 */
export function CreatorAmountCell({ deal }: { deal: OwnerDealRow }) {
  if (deal.kind !== 'PAID' && deal.creatorAmountPaise === 0) {
    return (
      <span className="c-ink-3">
        {deal.kind === 'BARTER_PRODUCTS' ? 'Products only' : 'Visit only'}
      </span>
    );
  }
  if (deal.creatorAmountPaise === null) return <span className="c-ink-3">Not set</span>;
  return <CreatorMoney paise={deal.creatorAmountPaise} />;
}

const NULL_LAST = Number.NEGATIVE_INFINITY;

/** The 7 columns of the deal table (docs/DESIGN.md section 5.13). */
export const DEAL_COLUMNS: DataColumn<OwnerDealRow>[] = [
  {
    key: 'deal',
    header: 'Deal',
    render: (d) => (
      <div className="owner-cell-lines min-w-0">
        <span className="owner-cell-title">{d.title ?? 'Untitled draft'}</span>
        <span className="c-ink-3 t-small">
          <span className="t-mono">{d.shortId}</span>{' '}
          <span className="owner-kind-badge">{OWNER_KIND_SHORT[d.kind]}</span>
          {d.hidden ? ' Hidden from totals' : ''}
        </span>
      </div>
    ),
    sortValue: (d) => (d.title ?? '').toLowerCase(),
  },
  {
    key: 'people',
    header: 'Brand to creator',
    render: (d) => (
      <span>
        {at(d.brand.username)} <span className="c-ink-3">to</span>{' '}
        {d.creator ? at(d.creator.username) : <span className="c-ink-3">no creator yet</span>}
      </span>
    ),
    sortValue: (d) => d.brand.username.toLowerCase(),
  },
  {
    key: 'status',
    header: 'Status',
    render: (d) => <StatusBadge status={d.status} />,
    sortValue: (d) => STATUS_LABEL[d.status],
  },
  {
    key: 'value',
    header: 'Deal value',
    numeric: true,
    render: (d) => amount(d.budgetPaise),
    sortValue: (d) => d.budgetPaise ?? NULL_LAST,
  },
  {
    key: 'creator',
    header: 'Creator amount',
    numeric: true,
    render: (d) => <CreatorAmountCell deal={d} />,
    sortValue: (d) => d.creatorAmountPaise ?? NULL_LAST,
  },
  {
    key: 'fee',
    header: 'ValueSkins fee',
    numeric: true,
    render: (d) => amount(d.commissionBasePaise),
    sortValue: (d) => d.commissionBasePaise ?? NULL_LAST,
  },
  {
    key: 'created',
    header: 'Created',
    render: (d) => formatDate(d.createdAt),
    sortValue: (d) => d.createdAt,
  },
];

/** One filter's pages; it is mounted afresh for every filter, so paging starts on page 1. */
function OwnerDealsTable({ filter }: { filter: OwnerDealFilter }) {
  const router = useRouter();
  const params = useSearchParams();
  const pages = useCursorPages();
  const list = useOwnerDeals(filter, pages.cursor);
  useOwnerSessionExpiry(list.error);
  const data = list.data;
  const filtered = Boolean(filter.range || filter.status || filter.q);

  if (list.isError) {
    return (
      <LoadError
        title="We could not load the deals"
        error={list.error}
        onRetry={() => void list.refetch()}
      />
    );
  }
  if (!data) {
    return (
      <div className="owner-panel" role="status" aria-busy="true" aria-label="Loading the deals">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="mt-3 h-5 w-1/2" />
        <Skeleton className="mt-3 h-5 w-3/4" />
      </div>
    );
  }
  return (
    <div className="owner-deals">
      <DataTable
        caption="Every deal"
        columns={DEAL_COLUMNS}
        rows={data.items}
        rowKey={(d) => d.id}
        onRowClick={(d) => router.push(ownerDealHref(d.id, params))}
        rowLabel={(d) => `Open deal ${d.shortId}`}
        rowClassName={(d) => (d.hidden ? 'owner-row-hidden' : undefined)}
        emptyText={filtered ? 'No deals match these filters' : 'No deals yet'}
      />
      {data.items.length > 0 ? (
        <Pager
          page={pages.page}
          summary={`${formatCount(data.total)} ${data.total === 1 ? 'deal' : 'deals'}`}
          nextCursor={data.nextCursor}
          noun="deals"
          onPrev={pages.prev}
          onNext={pages.next}
        />
      ) : null}
    </div>
  );
}

/**
 * Every deal on /owner (SPEC 12a), drafts included, newest first, 25 a page. The range is on the
 * creation date here. Status, search and the hidden toggle live in the page URL.
 */
export function OwnerDealsSection({ range }: { range: OwnerDateRange | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = (usePathname() ?? '/owner').replace(/^(\/owner\/deals)\/.*$/, '$1');
  const urlStatus = params?.get('status');
  const filter: OwnerDealFilter = {
    range,
    kind: useOwnerKind(),
    status: isStatus(urlStatus) ? urlStatus : '',
    q: cleanSearch(params?.get('q') ?? ''),
    showHidden: params?.get('hidden') === 'true',
  };
  const [text, setText] = useState(filter.q);

  const go = (changes: Parameters<typeof ownerFilterHref>[1]) =>
    router.replace(ownerFilterHref(params, changes, pathname));

  // The search runs a moment after typing stops, as on /admin/deals.
  useEffect(() => {
    const next = cleanSearch(text);
    if (next === filter.q) return;
    const timer = setTimeout(() => go({ q: next }), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const filterKey = [
    range?.from,
    range?.to,
    filter.kind,
    filter.status,
    filter.q,
    String(filter.showHidden),
  ].join('|');

  return (
    <section className="owner-section" aria-labelledby="owner-deals-heading">
      <div className="owner-section-head owner-section-row">
        <h2 id="owner-deals-heading" className="hm-h3 owner-heading-tip">
          Every deal
          <InfoTip label="Every deal">
            By the date the deal was created, in India Standard Time. Drafts included, newest first,
            25 a page. Sorting by a column sorts the 25 deals of the page shown. Open a deal for
            everything about it, and to hide it from the totals.
          </InfoTip>
        </h2>
        <OwnerDownloadButton
          section="deals"
          label="every deal"
          range={filter.range}
          filters={{
            status: filter.status,
            q: filter.q,
            showHidden: filter.showHidden ? 'true' : '',
          }}
        />
      </div>
      <form
        role="search"
        aria-label="Filter deals"
        className="owner-filters"
        onSubmit={(e) => {
          e.preventDefault();
          go({ q: cleanSearch(text) });
        }}
      >
        <Field id="owner-status" label="Status">
          <Select
            id="owner-status"
            value={filter.status}
            onChange={(e) => go({ status: e.target.value })}
          >
            <option value="">All statuses</option>
            {DEAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id="owner-search"
          label="Search"
          help="A short id, or a brand's or creator's username."
        >
          <Input
            id="owner-search"
            value={text}
            maxLength={SEARCH_MAX + 1}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="owner-search-help"
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <Checkbox
          label="Show hidden deals"
          checked={filter.showHidden}
          onChange={(e) => go({ hidden: e.target.checked ? 'true' : '' })}
        />
      </form>
      <OwnerDealsTable key={filterKey} filter={filter} />
    </section>
  );
}
