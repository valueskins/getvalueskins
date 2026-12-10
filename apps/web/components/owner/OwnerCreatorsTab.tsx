'use client';

import {
  OWNER_ACCOUNT_TYPE_LABEL,
  OWNER_CREATOR_SORTS,
  OWNER_GENDER_LABEL,
  type OwnerCreatorRow,
  type OwnerCreatorSort,
  type OwnerDateRange,
} from '@valueskins/shared';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Pager, useCursorPages } from '@/components/admin/Pager';
import { Field, Input, Select } from '@/components/ui/Field';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { at } from '@/lib/dealView';
import { formatCount, formatDate } from '@/lib/format';
import { Facts, Group } from './OwnerDealDrawer';
import { OwnerDownloadButton } from './OwnerDownloadButton';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { CreatorMoney } from './OwnerMoney';
import {
  BreakdownChart,
  DeletedLine,
  PersonDeals,
  SignupsChart,
  useDebouncedChange,
  useSyncedBox,
} from './OwnerPeopleParts';
import {
  useOwnerCreators,
  useOwnerKind,
  useOwnerUsersSummary,
  type OwnerCreatorFilter,
} from './ownerApi';
import {
  PEOPLE_CITY_MAX,
  PEOPLE_SEARCH_MAX,
  cleanCity,
  cleanPeopleSearch,
  groupTopCities,
} from './ownerPeople';
import { ownerFilterHref, ownerPreviousRange, readOwnerRange } from './ownerRange';
import { DataTable, type DataColumn } from './ui/DataTable';
import { DetailsDrawer } from './ui/DetailsDrawer';
import { HeadlineCard } from './ui/HeadlineCard';
import { InfoTip } from './ui/InfoTip';

const ALL_TYPES = 'All deal types.';
const TOP_CITIES = 8;

function grey(text: string) {
  return <span className="c-ink-3">{text}</span>;
}

/**
 * The five creator cards (SPEC 12a). Creators is everyone right now; the other four are the
 * creators who signed up in the range, and New in range is set against the period before.
 */
function CreatorCards({ range }: { range: OwnerDateRange | null }) {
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
  const c = summary.data?.creators;
  return (
    <div className="owner-headlines">
      <HeadlineCard
        label="Creators"
        info={`Everyone with a creator account right now, whatever the range. Deleted accounts are not counted. ${ALL_TYPES}`}
        loading={!allTime.data && !allTime.isError}
        error={allTime.isError ? allTime.error : undefined}
        onRetry={() => void allTime.refetch()}
        value={allTime.data ? formatCount(allTime.data.creators.total) : undefined}
      />
      <HeadlineCard
        label="New in range"
        info={`Creators who signed up in the range, by India Standard Time date, against the period before. ${ALL_TYPES}`}
        {...state}
        value={c ? formatCount(c.total) : undefined}
        current={c && range ? c.total : undefined}
        previous={before.data ? before.data.creators.total : null}
        series={summary.data?.series.points.map((p) => p.creators)}
      />
      <HeadlineCard
        label="Finished onboarding"
        info={`Of the creators who signed up in the range, those who completed the profile steps. ${ALL_TYPES}`}
        {...state}
        value={c ? formatCount(c.onboarded) : undefined}
        sub={c ? `${formatCount(c.emailVerified)} verified their email` : undefined}
      />
      <HeadlineCard
        label="UPI saved"
        info={`Of the creators who signed up in the range, those who saved a UPI ID, so a brand can pay them. ${ALL_TYPES}`}
        {...state}
        value={c ? formatCount(c.upiSaved) : undefined}
      />
      <HeadlineCard
        label="Active in the last 30 days"
        info={`Of the creators who signed up in the range, those who opened the app in the last 30 days. ${ALL_TYPES}`}
        {...state}
        value={c ? formatCount(c.active30Days) : undefined}
        sub={c ? `${formatCount(c.active7Days)} in the last 7 days` : undefined}
      />
    </div>
  );
}

/** "Sign-ups" and the four breakdowns of the creators who signed up in the range. */
function CreatorCharts({ range }: { range: OwnerDateRange | null }) {
  const summary = useOwnerUsersSummary(range);
  if (summary.isError) {
    return (
      <LoadError
        title="We could not load the creator charts"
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
        aria-label="Loading the creator charts"
      >
        <div className="owner-skeleton-block" />
      </div>
    );
  }
  const c = summary.data.creators;
  const of = `Creators who signed up in the range. ${ALL_TYPES}`;
  return (
    <>
      <SignupsChart series={summary.data.series} which="creators" total={c.total} />
      <div className="owner-breakdowns-row">
        <BreakdownChart
          title="City"
          info={`${of} The ${TOP_CITIES} biggest cities, then every other city as Other. Spellings that differ only in capital letters or spaces count as one.`}
          items={groupTopCities(c.byCity, TOP_CITIES)}
        />
        <BreakdownChart title="Gender" info={of} items={c.byGender} />
        <BreakdownChart title="Age band" info={of} items={c.byAge} />
        <BreakdownChart title="Follower band" info={of} items={c.byFollowers} />
      </div>
    </>
  );
}

/** The 7 columns of the creator table (docs/DESIGN.md section 5.13). */
const CREATOR_COLUMNS: DataColumn<OwnerCreatorRow>[] = [
  {
    key: 'creator',
    header: 'Creator',
    render: (r) => (
      <div className="owner-cell-lines min-w-0">
        <span className="owner-cell-title">{at(r.username)}</span>
        <span className="c-ink-3 t-small">{r.name}</span>
      </div>
    ),
  },
  { key: 'city', header: 'City', render: (r) => r.city ?? grey('Not given') },
  {
    key: 'followers',
    header: 'Followers',
    numeric: true,
    render: (r) => (r.followers === null ? grey('Not known') : formatCount(r.followers)),
  },
  {
    key: 'completed',
    header: 'Deals completed',
    numeric: true,
    render: (r) => formatCount(r.dealsCompleted),
    sortValue: (r) => r.dealsCompleted,
  },
  {
    key: 'earned',
    header: 'Earned',
    numeric: true,
    render: (r) => <CreatorMoney paise={r.totalEarnedPaise} />,
    sortValue: (r) => r.totalEarnedPaise,
  },
  {
    key: 'owed',
    header: 'Still owed',
    numeric: true,
    render: (r) => <CreatorMoney paise={r.amountOwedPaise} />,
  },
  {
    key: 'active',
    header: 'Last active',
    render: (r) => (r.lastActiveAt ? formatDate(r.lastActiveAt) : grey('Never')),
  },
];

/** Everything the creator table does not show (SPEC 12a). Never a UPI ID, PAN, address or phone. */
function CreatorDrawer({ row, onClose }: { row: OwnerCreatorRow; onClose: () => void }) {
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
          </Facts>
        </Group>
        <Group title="Profile" level={3}>
          <Facts>
            <dt>Age</dt>
            <dd>{row.age ?? grey('Not given')}</dd>
            <dt>Gender</dt>
            <dd>{row.gender ? OWNER_GENDER_LABEL[row.gender] : grey('Not given')}</dd>
            <dt>Account type</dt>
            <dd>
              {row.accountType
                ? (OWNER_ACCOUNT_TYPE_LABEL[row.accountType] ?? row.accountType)
                : grey('None')}
            </dd>
            <dt>City</dt>
            <dd>{row.city ?? grey('Not given')}</dd>
            <dt>Followers</dt>
            <dd>{row.followers === null ? grey('Not known') : formatCount(row.followers)}</dd>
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
            <dt>UPI ID saved</dt>
            <dd>{row.upiSaved ? 'Yes' : 'No'}</dd>
          </Facts>
        </Group>
        <Group title="Activity" level={3}>
          <Facts>
            <dt>Applications sent</dt>
            <dd>{formatCount(row.applicationsSent)}</dd>
            <dt>Deals confirmed</dt>
            <dd>{formatCount(row.dealsConfirmed)}</dd>
            <dt>Deals completed</dt>
            <dd>{formatCount(row.dealsCompleted)}</dd>
            <dt>Earned</dt>
            <dd>
              <CreatorMoney paise={row.totalEarnedPaise} />
            </dd>
            <dt>Still owed</dt>
            <dd>
              <CreatorMoney paise={row.amountOwedPaise} />
            </dd>
          </Facts>
        </Group>
        <Group title="Deals" level={3}>
          <PersonDeals who={{ creatorId: row.id }} />
        </Group>
      </div>
    </DetailsDrawer>
  );
}

function isCreatorSort(value: string | null | undefined): value is OwnerCreatorSort {
  return Boolean(value) && (OWNER_CREATOR_SORTS as readonly string[]).includes(value!);
}

/** One filter's pages; mounted afresh for every filter and sort, so paging starts on page 1. */
function CreatorsTable({
  filter,
  onSort,
}: {
  filter: OwnerCreatorFilter;
  onSort: (key: string) => void;
}) {
  const pages = useCursorPages();
  const list = useOwnerCreators(filter, pages.cursor);
  const [open, setOpen] = useState<OwnerCreatorRow | null>(null);
  useOwnerSessionExpiry(list.error);
  const data = list.data;
  if (list.isError) {
    return (
      <LoadError
        title="We could not load the creators"
        error={list.error}
        onRetry={() => void list.refetch()}
      />
    );
  }
  if (!data) {
    return (
      <div className="owner-panel" role="status" aria-busy="true" aria-label="Loading the creators">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="mt-3 h-5 w-1/2" />
        <Skeleton className="mt-3 h-5 w-3/4" />
      </div>
    );
  }
  const filtered = Boolean(filter.q || filter.city || filter.onboarded);
  return (
    <div className="owner-deals">
      <DataTable
        caption="Every creator"
        columns={CREATOR_COLUMNS}
        rows={data.items}
        rowKey={(r) => r.id}
        onRowClick={setOpen}
        rowLabel={(r) => `Open creator ${at(r.username)}`}
        emptyText={filtered ? 'No creators match these filters' : 'No creators in this range yet'}
        sort={filter.sort === 'newest' ? null : { key: filter.sort, direction: 'desc' }}
        onSort={onSort}
      />
      {data.items.length > 0 ? (
        <Pager
          page={pages.page}
          summary={`${formatCount(data.total)} ${data.total === 1 ? 'creator' : 'creators'}`}
          nextCursor={data.nextCursor}
          noun="creators"
          onPrev={pages.prev}
          onNext={pages.next}
        />
      ) : null}
      {open ? <CreatorDrawer row={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/** The creator table (SPEC 12a): search, city, onboarding and the sort live in the page URL. */
function CreatorsSection({ range }: { range: OwnerDateRange | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname() ?? '/owner/creators';
  const summary = useOwnerUsersSummary(range);
  const urlOnboarded = params?.get('onboarded');
  const urlSort = params?.get('csort');
  const filter: OwnerCreatorFilter = {
    range,
    kind: useOwnerKind(),
    q: cleanPeopleSearch(params?.get('cq') ?? ''),
    city: cleanCity(params?.get('city') ?? ''),
    onboarded: urlOnboarded === 'true' || urlOnboarded === 'false' ? urlOnboarded : '',
    sort: isCreatorSort(urlSort) ? urlSort : 'newest',
  };
  const [search, setSearch] = useState(filter.q);
  const [city, setCity] = useState(filter.city);
  useSyncedBox(search, filter.q, cleanPeopleSearch, setSearch);
  useSyncedBox(city, filter.city, cleanCity, setCity);
  const go = (changes: Parameters<typeof ownerFilterHref>[1]) =>
    router.replace(ownerFilterHref(params, changes, pathname));
  useDebouncedChange(cleanPeopleSearch(search), filter.q, (value) => go({ cq: value }));
  useDebouncedChange(cleanCity(city), filter.city, (value) => go({ city: value }));

  // A ranking header asks the API for that ranking; a second click goes back to newest first.
  const onSort = (key: string) => go({ csort: filter.sort === key ? '' : key });

  const filterKey = [
    range?.from,
    range?.to,
    filter.kind,
    filter.q,
    filter.city,
    filter.onboarded,
    filter.sort,
  ].join('|');
  return (
    <section className="owner-section" aria-labelledby="owner-creators-heading">
      <div className="owner-section-head owner-section-row">
        <h2 id="owner-creators-heading" className="hm-h3 owner-heading-tip">
          Every creator
          <InfoTip label="Every creator">
            Creators who signed up in the range, newest first, 25 a page. Sorting by Deals completed
            or Earned ranks every creator that matches, biggest first; click again for newest first.
            Deals, earned and still owed follow the deal type and leave hidden deals out. Open a
            creator for everything about them.
          </InfoTip>
        </h2>
        <OwnerDownloadButton
          section="creators"
          label="every creator"
          range={range}
          filters={{ q: filter.q, city: filter.city, onboarded: filter.onboarded }}
        />
      </div>
      <form
        role="search"
        aria-label="Filter creators"
        className="owner-filters"
        onSubmit={(e) => e.preventDefault()}
      >
        <Field id="owner-creator-search" label="Search creators" help="A username or name.">
          <Input
            id="owner-creator-search"
            value={search}
            maxLength={PEOPLE_SEARCH_MAX + 1}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="owner-creator-search-help"
            onChange={(e) => setSearch(e.target.value)}
          />
        </Field>
        <Field id="owner-creator-city" label="City">
          <Input
            id="owner-creator-city"
            value={city}
            maxLength={PEOPLE_CITY_MAX + 1}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCity(e.target.value)}
          />
        </Field>
        <Field id="owner-creator-onboarded" label="Onboarding">
          <Select
            id="owner-creator-onboarded"
            value={filter.onboarded}
            onChange={(e) => go({ onboarded: e.target.value })}
          >
            <option value="">All creators</option>
            <option value="true">Finished onboarding</option>
            <option value="false">Not finished</option>
          </Select>
        </Field>
      </form>
      <CreatorsTable key={filterKey} filter={filter} onSort={onSort} />
      {summary.data ? <DeletedLine count={summary.data.creators.deleted} /> : null}
    </section>
  );
}

/**
 * The Creators tab (SPEC 12a): five cards, Sign-ups, four breakdowns, then every creator. The range
 * is on the sign-up date. Each part loads and fails on its own.
 */
export function OwnerCreatorsTab({ range }: { range: OwnerDateRange | null }) {
  return (
    <>
      <CreatorCards range={range} />
      <CreatorCharts range={range} />
      <CreatorsSection range={range} />
    </>
  );
}
