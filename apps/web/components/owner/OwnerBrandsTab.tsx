'use client';

import {
  OWNER_BRAND_SORTS,
  type OwnerBrandRow,
  type OwnerBrandSort,
  type OwnerDateRange,
} from '@valueskins/shared';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Pager, useCursorPages } from '@/components/admin/Pager';
import { Field, Input } from '@/components/ui/Field';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { at } from '@/lib/dealView';
import { formatCount, formatDate } from '@/lib/format';
import { Facts, Group } from './OwnerDealDrawer';
import { OwnerDownloadButton } from './OwnerDownloadButton';
import { useOwnerSessionExpiry } from './OwnerFrame';
import {
  DeletedLine,
  PersonDeals,
  SignupsChart,
  useDebouncedChange,
  useSyncedBox,
} from './OwnerPeopleParts';
import {
  useOwnerBrands,
  useOwnerKind,
  useOwnerUsersSummary,
  type OwnerBrandFilter,
} from './ownerApi';
import { PEOPLE_SEARCH_MAX, cleanPeopleSearch } from './ownerPeople';
import { ownerFilterHref, ownerPreviousRange, readOwnerRange } from './ownerRange';
import { DataTable, type DataColumn } from './ui/DataTable';
import { DetailsDrawer } from './ui/DetailsDrawer';
import { HeadlineCard } from './ui/HeadlineCard';
import { InfoTip } from './ui/InfoTip';

const ALL_TYPES = 'All deal types.';

function grey(text: string) {
  return <span className="c-ink-3">{text}</span>;
}

/**
 * The five brand cards (SPEC 12a). Brands is everyone right now; the other four are the brands who
 * signed up in the range, and New in range is set against the period before.
 */
function BrandCards({ range }: { range: OwnerDateRange | null }) {
  const params = useSearchParams();
  const summary = useOwnerUsersSummary(range);
  const everyone = useOwnerUsersSummary(null, range !== null);
  const previousRange = ownerPreviousRange(readOwnerRange(params, new Date()));
  const before = useOwnerUsersSummary(previousRange, previousRange !== null);
  useOwnerSessionExpiry(summary.error);
  useOwnerSessionExpiry(everyone.error);
  useOwnerSessionExpiry(before.error);
  const allTime = range ? everyone : summary;
  const state = {
    loading: !summary.data && !summary.isError,
    error: summary.isError ? summary.error : undefined,
    onRetry: () => void summary.refetch(),
  };
  const b = summary.data?.brands;
  return (
    <div className="owner-headlines">
      <HeadlineCard
        label="Brands"
        info={`Everyone with a brand account right now, whatever the range. Deleted accounts are not counted. ${ALL_TYPES}`}
        loading={!allTime.data && !allTime.isError}
        error={allTime.isError ? allTime.error : undefined}
        onRetry={() => void allTime.refetch()}
        value={allTime.data ? formatCount(allTime.data.brands.total) : undefined}
      />
      <HeadlineCard
        label="New in range"
        info={`Brands who signed up in the range, by India Standard Time date, against the period before. ${ALL_TYPES}`}
        {...state}
        value={b ? formatCount(b.total) : undefined}
        current={b && range ? b.total : undefined}
        previous={before.data ? before.data.brands.total : null}
        series={summary.data?.series.points.map((p) => p.brands)}
      />
      <HeadlineCard
        label="Finished onboarding"
        info={`Of the brands who signed up in the range, those who completed the profile steps. ${ALL_TYPES}`}
        {...state}
        value={b ? formatCount(b.onboarded) : undefined}
        sub={
          b
            ? `${formatCount(b.billingAdded)} with billing details, ${formatCount(b.gstinAdded)} with a GSTIN`
            : undefined
        }
      />
      <HeadlineCard
        label="Posted at least one deal"
        info={`Of the brands who signed up in the range, those with at least one published deal that is not hidden. ${ALL_TYPES}`}
        {...state}
        value={b ? formatCount(b.postedDeal) : undefined}
      />
      <HeadlineCard
        label="Active in the last 30 days"
        info={`Of the brands who signed up in the range, those who opened the app in the last 30 days. ${ALL_TYPES}`}
        {...state}
        value={b ? formatCount(b.active30Days) : undefined}
        sub={
          b
            ? `${formatCount(b.active7Days)} in the last 7 days, ${formatCount(b.emailVerified)} verified their email`
            : undefined
        }
      />
    </div>
  );
}

function BrandSignups({ range }: { range: OwnerDateRange | null }) {
  const summary = useOwnerUsersSummary(range);
  if (summary.isError) {
    return (
      <LoadError
        title="We could not load the sign-ups"
        error={summary.error}
        onRetry={() => void summary.refetch()}
      />
    );
  }
  if (!summary.data) {
    return (
      <div
        className="owner-chart-card"
        role="status"
        aria-busy="true"
        aria-label="Loading the sign-ups"
      >
        <div className="owner-skeleton-block" />
      </div>
    );
  }
  return (
    <SignupsChart series={summary.data.series} which="brands" total={summary.data.brands.total} />
  );
}

/** The 7 columns of the brand table (docs/DESIGN.md section 5.13). */
const BRAND_COLUMNS: DataColumn<OwnerBrandRow>[] = [
  {
    key: 'brand',
    header: 'Brand',
    render: (r) => (
      <div className="owner-cell-lines min-w-0">
        <span className="owner-cell-title">{at(r.username)}</span>
        <span className="c-ink-3 t-small">{r.billingName ?? 'No billing yet'}</span>
      </div>
    ),
  },
  {
    key: 'state',
    header: 'Billing state',
    render: (r) => r.billingState ?? grey('No billing yet'),
  },
  {
    key: 'posted',
    header: 'Deals posted',
    numeric: true,
    render: (r) => formatCount(r.dealsPosted),
  },
  {
    key: 'completed',
    header: 'Deals completed',
    numeric: true,
    render: (r) => formatCount(r.dealsCompleted),
  },
  {
    key: 'spend',
    header: 'Total spend',
    numeric: true,
    render: (r) => <Money paise={r.totalSpendPaise} />,
    sortValue: (r) => r.totalSpendPaise,
  },
  {
    key: 'fees',
    header: 'ValueSkins fees',
    numeric: true,
    render: (r) => <Money paise={r.feesPaidPaise} />,
  },
  {
    key: 'active',
    header: 'Last active',
    render: (r) => (r.lastActiveAt ? formatDate(r.lastActiveAt) : grey('Never')),
  },
];

/** Everything the brand table does not show (SPEC 12a). */
function BrandDrawer({ row, onClose }: { row: OwnerBrandRow; onClose: () => void }) {
  return (
    <DetailsDrawer title={at(row.username)} onClose={onClose}>
      <div className="owner-person-drawer">
        <Group title="Contact" level={3}>
          <Facts>
            <dt>Name</dt>
            <dd>{row.name}</dd>
            <dt>Email</dt>
            <dd className="owner-cell-email">{row.email ?? grey('No email')}</dd>
            <dt>Email verified</dt>
            <dd>{row.emailVerified ? 'Yes' : 'No'}</dd>
            <dt>Website</dt>
            <dd className="owner-cell-email">{row.website ?? grey('None')}</dd>
          </Facts>
        </Group>
        <Group title="Billing" level={3}>
          <Facts>
            <dt>Billing name</dt>
            <dd>{row.billingName ?? grey('No billing yet')}</dd>
            <dt>Billing state</dt>
            <dd>{row.billingState ?? grey('No billing yet')}</dd>
            <dt>GSTIN</dt>
            <dd>{row.gstin ? <span className="t-mono">{row.gstin}</span> : grey('None')}</dd>
          </Facts>
        </Group>
        <Group title="Account" level={3}>
          <Facts>
            <dt>Joined</dt>
            <dd>{formatDate(row.joinedAt)}</dd>
            <dt>Onboarding</dt>
            <dd>{row.onboarded ? 'Finished' : 'Not finished'}</dd>
            <dt>Last active</dt>
            <dd>{row.lastActiveAt ? formatDate(row.lastActiveAt) : grey('Never')}</dd>
          </Facts>
        </Group>
        <Group title="Activity" level={3}>
          <Facts>
            <dt>Deals posted</dt>
            <dd>{formatCount(row.dealsPosted)}</dd>
            <dt>Fee paid</dt>
            <dd>{formatCount(row.dealsFeePaid)}</dd>
            <dt>Deals completed</dt>
            <dd>{formatCount(row.dealsCompleted)}</dd>
            <dt>Cancelled</dt>
            <dd>{formatCount(row.dealsCancelled)}</dd>
            <dt>Total spend</dt>
            <dd>
              <Money paise={row.totalSpendPaise} />
            </dd>
            <dt>ValueSkins fees paid</dt>
            <dd>
              <Money paise={row.feesPaidPaise} />
            </dd>
          </Facts>
        </Group>
        <Group title="Deals" level={3}>
          <PersonDeals who={{ brandId: row.id }} />
        </Group>
      </div>
    </DetailsDrawer>
  );
}

function isBrandSort(value: string | null | undefined): value is OwnerBrandSort {
  return Boolean(value) && (OWNER_BRAND_SORTS as readonly string[]).includes(value!);
}

/** One filter's pages; mounted afresh for every filter and sort, so paging starts on page 1. */
function BrandsTable({
  filter,
  onSort,
}: {
  filter: OwnerBrandFilter;
  onSort: (key: string) => void;
}) {
  const pages = useCursorPages();
  const list = useOwnerBrands(filter, pages.cursor);
  const [open, setOpen] = useState<OwnerBrandRow | null>(null);
  useOwnerSessionExpiry(list.error);
  const data = list.data;
  if (list.isError) {
    return (
      <LoadError
        title="We could not load the brands"
        error={list.error}
        onRetry={() => void list.refetch()}
      />
    );
  }
  if (!data) {
    return (
      <div className="owner-panel" role="status" aria-busy="true" aria-label="Loading the brands">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="mt-3 h-5 w-1/2" />
        <Skeleton className="mt-3 h-5 w-3/4" />
      </div>
    );
  }
  return (
    <div className="owner-deals">
      <DataTable
        caption="Every brand"
        columns={BRAND_COLUMNS}
        rows={data.items}
        rowKey={(r) => r.id}
        onRowClick={setOpen}
        rowLabel={(r) => `Open brand ${at(r.username)}`}
        emptyText={filter.q ? 'No brands match this search' : 'No brands in this range yet'}
        sort={filter.sort === 'newest' ? null : { key: filter.sort, direction: 'desc' }}
        onSort={onSort}
      />
      {data.items.length > 0 ? (
        <Pager
          page={pages.page}
          summary={`${formatCount(data.total)} ${data.total === 1 ? 'brand' : 'brands'}`}
          nextCursor={data.nextCursor}
          noun="brands"
          onPrev={pages.prev}
          onNext={pages.next}
        />
      ) : null}
      {open ? <BrandDrawer row={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/** The brand table (SPEC 12a): the search and the sort live in the page URL. */
function BrandsSection({ range }: { range: OwnerDateRange | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname() ?? '/owner/brands';
  const summary = useOwnerUsersSummary(range);
  const urlSort = params?.get('bsort');
  const filter: OwnerBrandFilter = {
    range,
    kind: useOwnerKind(),
    q: cleanPeopleSearch(params?.get('bq') ?? ''),
    sort: isBrandSort(urlSort) ? urlSort : 'newest',
  };
  const [search, setSearch] = useState(filter.q);
  useSyncedBox(search, filter.q, cleanPeopleSearch, setSearch);
  const go = (changes: Parameters<typeof ownerFilterHref>[1]) =>
    router.replace(ownerFilterHref(params, changes, pathname));
  useDebouncedChange(cleanPeopleSearch(search), filter.q, (value) => go({ bq: value }));

  // The Total spend header asks the API for the ranking; a second click goes back to newest first.
  const onSort = (key: string) => go({ bsort: filter.sort === key ? '' : key });

  const filterKey = [range?.from, range?.to, filter.kind, filter.q, filter.sort].join('|');
  return (
    <section className="owner-section" aria-labelledby="owner-brands-heading">
      <div className="owner-section-head owner-section-row">
        <h2 id="owner-brands-heading" className="hm-h3 owner-heading-tip">
          Every brand
          <InfoTip label="Every brand">
            Brands who signed up in the range, newest first, 25 a page. Sorting by Total spend ranks
            every brand that matches, biggest first; click again for newest first. Total spend is
            the deal value of each deal whose fee was paid, with the ValueSkins fee inside it. Deal
            columns follow the deal type and leave hidden deals out. Open a brand for everything
            about it.
          </InfoTip>
        </h2>
        <OwnerDownloadButton
          section="brands"
          label="every brand"
          range={range}
          filters={{ q: filter.q }}
        />
      </div>
      <form
        role="search"
        aria-label="Filter brands"
        className="owner-filters"
        onSubmit={(e) => e.preventDefault()}
      >
        <Field
          id="owner-brand-search"
          label="Search brands"
          help="A username, name or billing name."
        >
          <Input
            id="owner-brand-search"
            value={search}
            maxLength={PEOPLE_SEARCH_MAX + 1}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="owner-brand-search-help"
            onChange={(e) => setSearch(e.target.value)}
          />
        </Field>
      </form>
      <BrandsTable key={filterKey} filter={filter} onSort={onSort} />
      {summary.data ? <DeletedLine count={summary.data.brands.deleted} /> : null}
    </section>
  );
}

/**
 * The Brands tab (SPEC 12a): five cards, Sign-ups, then every brand. The range is on the sign-up
 * date. Each part loads and fails on its own.
 */
export function OwnerBrandsTab({ range }: { range: OwnerDateRange | null }) {
  return (
    <>
      <BrandCards range={range} />
      <BrandSignups range={range} />
      <BrandsSection range={range} />
    </>
  );
}
