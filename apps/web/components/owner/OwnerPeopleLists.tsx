'use client';

import {
  OWNER_ACCOUNT_TYPE_LABEL,
  OWNER_GENDER_LABEL,
  type OwnerBrandRow,
  type OwnerCreatorRow,
  type OwnerDateRange,
} from '@valueskins/shared';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Pager, useCursorPages } from '@/components/admin/Pager';
import { Field, Input, Select } from '@/components/ui/Field';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { at } from '@/lib/dealView';
import { formatCount, formatDate } from '@/lib/format';
import { OwnerDownloadButton } from './OwnerDownloadButton';
import { useOwnerSessionExpiry } from './OwnerFrame';
import {
  useOwnerBrands,
  useOwnerCreators,
  useOwnerKind,
  type OwnerBrandFilter,
  type OwnerCreatorFilter,
} from './ownerApi';
import { ownerFilterHref } from './ownerRange';

const SEARCH_MAX = 40;
const CITY_MAX = 100;
const DEBOUNCE_MS = 300;

/** What a search sends: no surrounding spaces, no leading @, at most 40 characters. */
function cleanSearch(value: string): string {
  return value.trim().replace(/^@/, '').trim().slice(0, SEARCH_MAX);
}

function cleanCity(value: string): string {
  return value.trim().slice(0, CITY_MAX);
}

/** Runs `apply` a moment after `text` stops changing, when it differs from the URL's value. */
function useDebouncedChange(text: string, current: string, apply: (value: string) => void) {
  useEffect(() => {
    if (text === current) return;
    const timer = setTimeout(() => apply(text), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);
}

/**
 * Puts the URL's value back in the box when the URL changes by some other way (a leaderboard link,
 * the back button). A box whose cleaned text already matches is left alone, so typing is not cut.
 */
function useSyncedBox(
  box: string,
  urlValue: string,
  clean: (value: string) => string,
  set: (value: string) => void,
) {
  useEffect(() => {
    if (clean(box) !== urlValue) set(urlValue);
  }, [urlValue]);
}

function none(text: string) {
  return <span className="c-ink-3">{text}</span>;
}

function when(value: string | null, empty: string) {
  return value ? formatDate(value) : none(empty);
}

function yesNo(value: boolean) {
  return value ? 'Yes' : <span className="c-ink-2">No</span>;
}

/** The name, username and email lines both lists start with. */
function PersonCell({
  username,
  name,
  email,
  emailVerified,
}: {
  username: string;
  name: string;
  email: string | null;
  emailVerified: boolean;
}) {
  return (
    <div className="owner-cell-lines">
      <span>{at(username)}</span>
      <span className="c-ink-2">{name}</span>
      {email ? (
        <span className="c-ink-2 owner-cell-email">{email}</span>
      ) : (
        <span className="c-ink-3">No email</span>
      )}
      <span className="c-ink-2">{emailVerified ? 'Email verified' : 'Email not verified'}</span>
    </div>
  );
}

function CreatorRow({ row }: { row: OwnerCreatorRow }) {
  return (
    <tr>
      <td data-label="Creator">
        <PersonCell
          username={row.username}
          name={row.name}
          email={row.email}
          emailVerified={row.emailVerified}
        />
      </td>
      <td data-label="City">{row.city ?? none('Not given')}</td>
      <td data-label="Age" className="num">
        {row.age ?? none('Not given')}
      </td>
      <td data-label="Gender">{row.gender ? OWNER_GENDER_LABEL[row.gender] : none('Not given')}</td>
      <td data-label="Followers" className="num">
        {row.followers === null ? none('Not known') : formatCount(row.followers)}
      </td>
      <td data-label="Account type">
        {row.accountType
          ? (OWNER_ACCOUNT_TYPE_LABEL[row.accountType] ?? row.accountType)
          : none('None')}
      </td>
      <td data-label="Joined">{formatDate(row.joinedAt)}</td>
      <td data-label="Onboarding">{row.onboarded ? 'Finished' : none('Not finished')}</td>
      <td data-label="Last active">{when(row.lastActiveAt, 'Never')}</td>
      <td data-label="UPI ID saved">{yesNo(row.upiSaved)}</td>
      <td data-label="Applications sent" className="num">
        {formatCount(row.applicationsSent)}
      </td>
      <td data-label="Deals confirmed" className="num">
        {formatCount(row.dealsConfirmed)}
      </td>
      <td data-label="Deals completed" className="num">
        {formatCount(row.dealsCompleted)}
      </td>
      <td data-label="Total earned" className="num">
        <Money paise={row.totalEarnedPaise} creator="total" />
      </td>
      <td data-label="Still owed" className="num">
        <Money paise={row.amountOwedPaise} creator="total" />
      </td>
    </tr>
  );
}

function BrandRow({ row }: { row: OwnerBrandRow }) {
  return (
    <tr>
      <td data-label="Brand">
        <PersonCell
          username={row.username}
          name={row.name}
          email={row.email}
          emailVerified={row.emailVerified}
        />
      </td>
      <td data-label="Billing name">{row.billingName ?? none('No billing yet')}</td>
      <td data-label="Billing state">{row.billingState ?? none('No billing yet')}</td>
      <td data-label="GSTIN">
        {row.gstin ? <span className="t-mono">{row.gstin}</span> : none('None')}
      </td>
      <td data-label="Website" className="owner-cell-email">
        {row.website ?? none('None')}
      </td>
      <td data-label="Joined">{formatDate(row.joinedAt)}</td>
      <td data-label="Onboarding">{row.onboarded ? 'Finished' : none('Not finished')}</td>
      <td data-label="Last active">{when(row.lastActiveAt, 'Never')}</td>
      <td data-label="Deals posted" className="num">
        {formatCount(row.dealsPosted)}
      </td>
      <td data-label="Fee paid" className="num">
        {formatCount(row.dealsFeePaid)}
      </td>
      <td data-label="Completed" className="num">
        {formatCount(row.dealsCompleted)}
      </td>
      <td data-label="Cancelled" className="num">
        {formatCount(row.dealsCancelled)}
      </td>
      <td data-label="Total spend" className="num">
        <Money paise={row.totalSpendPaise} />
      </td>
      <td data-label="ValueSkins fees paid" className="num">
        <Money paise={row.feesPaidPaise} />
      </td>
    </tr>
  );
}

const CREATOR_HEADINGS = [
  'Creator',
  'City',
  'Age',
  'Gender',
  'Followers',
  'Account type',
  'Joined',
  'Onboarding',
  'Last active',
  'UPI ID saved',
  'Applications sent',
  'Deals confirmed',
  'Deals completed',
  'Total earned',
  'Still owed',
];

const BRAND_HEADINGS = [
  'Brand',
  'Billing name',
  'Billing state',
  'GSTIN',
  'Website',
  'Joined',
  'Onboarding',
  'Last active',
  'Deals posted',
  'Fee paid',
  'Completed',
  'Cancelled',
  'Total spend',
  'ValueSkins fees paid',
];

/** What every list shows while loading, when empty and when it failed, around its table. */
function ListFrame<T>({
  query,
  label,
  noun,
  filtered,
  headings,
  pages,
  children,
}: {
  query: {
    data: { items: T[]; nextCursor: string | null; total: number } | undefined;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  label: string;
  noun: [string, string];
  filtered: boolean;
  headings: string[];
  pages: ReturnType<typeof useCursorPages>;
  children: (items: T[]) => React.ReactNode;
}) {
  const data = query.data;
  if (query.isError) {
    return (
      <LoadError
        title={`We could not load the ${noun[1]}`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!data) {
    return (
      <div
        className="owner-panel"
        role="status"
        aria-busy="true"
        aria-label={`Loading the ${noun[1]}`}
      >
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="mt-3 h-5 w-1/2" />
        <Skeleton className="mt-3 h-5 w-3/4" />
      </div>
    );
  }
  if (data.items.length === 0) {
    return (
      <p className="owner-panel owner-empty">
        {filtered ? `No ${noun[1]} match these filters` : `No ${noun[1]} in this range yet`}
      </p>
    );
  }
  return (
    <div className="owner-deals">
      <div className="dt-wrap owner-deals-wrap" tabIndex={0} role="region" aria-label={label}>
        <table className="dt dt-stack">
          <thead>
            <tr>
              {headings.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children(data.items)}</tbody>
        </table>
      </div>
      <Pager
        page={pages.page}
        summary={`${formatCount(data.total)} ${data.total === 1 ? noun[0] : noun[1]}`}
        nextCursor={data.nextCursor}
        noun={noun[1]}
        onPrev={pages.prev}
        onNext={pages.next}
      />
    </div>
  );
}

/** One filter's pages; mounted afresh for every filter, so paging starts on page 1. */
function CreatorsTable({ filter }: { filter: OwnerCreatorFilter }) {
  const pages = useCursorPages();
  const list = useOwnerCreators(filter, pages.cursor);
  useOwnerSessionExpiry(list.error);
  return (
    <ListFrame
      query={list}
      label="Creators table"
      noun={['creator', 'creators']}
      filtered={Boolean(filter.q || filter.city || filter.onboarded)}
      headings={CREATOR_HEADINGS}
      pages={pages}
    >
      {(items) => items.map((row) => <CreatorRow key={row.id} row={row} />)}
    </ListFrame>
  );
}

function BrandsTable({ filter }: { filter: OwnerBrandFilter }) {
  const pages = useCursorPages();
  const list = useOwnerBrands(filter, pages.cursor);
  useOwnerSessionExpiry(list.error);
  return (
    <ListFrame
      query={list}
      label="Brands table"
      noun={['brand', 'brands']}
      filtered={Boolean(filter.q)}
      headings={BRAND_HEADINGS}
      pages={pages}
    >
      {(items) => items.map((row) => <BrandRow key={row.id} row={row} />)}
    </ListFrame>
  );
}

/** The creators list (SPEC 12a): search, city and onboarding filters live in the page URL. */
export function OwnerCreatorsList({ range }: { range: OwnerDateRange | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = (usePathname() ?? '/owner').replace(/^(\/owner\/deals)\/.*$/, '$1');
  const urlOnboarded = params?.get('onboarded');
  const filter: OwnerCreatorFilter = {
    range,
    kind: useOwnerKind(),
    q: cleanSearch(params?.get('cq') ?? ''),
    city: cleanCity(params?.get('city') ?? ''),
    onboarded: urlOnboarded === 'true' || urlOnboarded === 'false' ? urlOnboarded : '',
  };
  const [search, setSearch] = useState(filter.q);
  const [city, setCity] = useState(filter.city);
  useSyncedBox(search, filter.q, cleanSearch, setSearch);
  useSyncedBox(city, filter.city, cleanCity, setCity);
  const go = (changes: Parameters<typeof ownerFilterHref>[1]) =>
    router.replace(ownerFilterHref(params, changes, pathname));

  useDebouncedChange(cleanSearch(search), filter.q, (value) => go({ cq: value }));
  useDebouncedChange(cleanCity(city), filter.city, (value) => go({ city: value }));

  const filterKey = [
    range?.from,
    range?.to,
    filter.kind,
    filter.q,
    filter.city,
    filter.onboarded,
  ].join('|');
  return (
    <div className="owner-people">
      <div className="owner-heading-row">
        <h3 className="hm-h3" id="owner-creators-heading">
          Every creator
        </h3>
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
        <Field
          id="owner-creator-search"
          label="Search creators"
          help="A creator's username or name."
        >
          <Input
            id="owner-creator-search"
            value={search}
            maxLength={SEARCH_MAX + 1}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="owner-creator-search-help"
            onChange={(e) => setSearch(e.target.value)}
          />
        </Field>
        <Field
          id="owner-creator-city"
          label="City"
          help="Ignores capital letters and extra spaces."
        >
          <Input
            id="owner-creator-city"
            value={city}
            maxLength={CITY_MAX + 1}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="owner-creator-city-help"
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
      <CreatorsTable key={filterKey} filter={filter} />
    </div>
  );
}

/** The brands list (SPEC 12a): the search lives in the page URL. */
export function OwnerBrandsList({ range }: { range: OwnerDateRange | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = (usePathname() ?? '/owner').replace(/^(\/owner\/deals)\/.*$/, '$1');
  const filter: OwnerBrandFilter = {
    range,
    kind: useOwnerKind(),
    q: cleanSearch(params?.get('bq') ?? ''),
  };
  const [search, setSearch] = useState(filter.q);
  useSyncedBox(search, filter.q, cleanSearch, setSearch);

  useDebouncedChange(cleanSearch(search), filter.q, (value) =>
    router.replace(ownerFilterHref(params, { bq: value }, pathname)),
  );

  const filterKey = [range?.from, range?.to, filter.kind, filter.q].join('|');
  return (
    <div className="owner-people">
      <div className="owner-heading-row">
        <h3 className="hm-h3" id="owner-brands-heading">
          Every brand
        </h3>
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
          help="A brand's username, name or billing name."
        >
          <Input
            id="owner-brand-search"
            value={search}
            maxLength={SEARCH_MAX + 1}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="owner-brand-search-help"
            onChange={(e) => setSearch(e.target.value)}
          />
        </Field>
      </form>
      <BrandsTable key={filterKey} filter={filter} />
    </div>
  );
}
