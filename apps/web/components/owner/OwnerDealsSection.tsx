'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  DEAL_STATUSES,
  OWNER_INVOICE_LABEL,
  type DealStatus,
  type OwnerDateRange,
  type OwnerDealRow,
} from '@valueskins/shared';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Pager, useCursorPages } from '@/components/admin/Pager';
import { StatusBadge } from '@/components/deal/StatusBadge';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { Checkbox, Field, Input, Select } from '@/components/ui/Field';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/errors';
import { STATUS_LABEL } from '@/lib/dealStatus';
import { at } from '@/lib/dealView';
import { formatCount, formatDate } from '@/lib/format';
import { OwnerDownloadButton } from './OwnerDownloadButton';
import { OwnerDealLink } from './OwnerDealLink';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { DealRazorpayAmount } from './OwnerMoney';
import { ownerKeys, useOwnerDeals, useOwnerKind, type OwnerDealFilter } from './ownerApi';
import { ownerFilterHref } from './ownerRange';

const SEARCH_MAX = 30;
const DEBOUNCE_MS = 300;

function isStatus(value: string | null | undefined): value is DealStatus {
  return Boolean(value) && (DEAL_STATUSES as readonly string[]).includes(value!);
}

/** What the search sends: no surrounding spaces, no leading @, at most 30 characters. */
function cleanSearch(value: string): string {
  return value.trim().replace(/^@/, '').trim().slice(0, SEARCH_MAX);
}

/** A date of the row, or a plain word while it has not happened. */
function day(value: string | null) {
  return value ? formatDate(value) : <span className="c-ink-3">Not yet</span>;
}

function amount(paise: number | null, creator?: 'total' | 'advance' | 'final') {
  return paise === null ? (
    <span className="c-ink-3">Not set</span>
  ) : (
    <Money paise={paise} creator={creator} />
  );
}

/** Hide from totals, or Show again for a hidden deal (SPEC 12a). Both reload every number. */
function VisibilityButton({ deal }: { deal: OwnerDealRow }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', `/owner/deals/${deal.id}/${deal.hidden ? 'unhide' : 'hide'}`);
      await Promise.all([
        client.invalidateQueries({ queryKey: ownerKeys.deals }),
        client.invalidateQueries({ queryKey: ownerKeys.summaries }),
        // Hiding a deal changes the earned, owed, spend and fee figures of the people lists.
        client.invalidateQueries({ queryKey: ownerKeys.people }),
        client.invalidateQueries({ queryKey: ownerKeys.progress }),
        client.invalidateQueries({ queryKey: ownerKeys.deal(deal.id) }),
      ]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="secondary"
        size="sm"
        loading={busy}
        onClick={() => void toggle()}
        aria-label={`${deal.hidden ? 'Show again' : 'Hide from totals'}: ${deal.shortId}`}
      >
        {deal.hidden ? 'Show again' : 'Hide from totals'}
      </Button>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Row({ deal }: { deal: OwnerDealRow }) {
  return (
    <tr className={cx(deal.hidden && 'owner-row-hidden')}>
      <td data-label="Deal">
        <div className="min-w-0">
          <OwnerDealLink id={deal.id}>{deal.shortId}</OwnerDealLink>
          <p className="owner-cell-title">{deal.title ?? 'Untitled draft'}</p>
          {deal.hidden ? <p className="t-small">Hidden from totals</p> : null}
        </div>
      </td>
      <td data-label="Status">
        <StatusBadge status={deal.status} />
      </td>
      <td data-label="Brand">
        <div className="owner-cell-lines">
          <span>{at(deal.brand.username)}</span>
          {deal.brand.name ? <span className="c-ink-2">{deal.brand.name}</span> : null}
          {deal.brand.billingName ? (
            <span className="c-ink-2">Billing: {deal.brand.billingName}</span>
          ) : null}
          <span className="c-ink-2">
            GSTIN: <span className="t-mono">{deal.brand.gstin ?? 'None'}</span>
          </span>
        </div>
      </td>
      <td data-label="Creator">
        {deal.creator ? (
          <div className="owner-cell-lines">
            <span>{at(deal.creator.username)}</span>
            {deal.creator.name ? <span className="c-ink-2">{deal.creator.name}</span> : null}
          </div>
        ) : (
          <span className="c-ink-3">None yet</span>
        )}
      </td>
      <td data-label="Applications" className="num">
        {formatCount(deal.applicationCount)}
      </td>
      <td data-label="Budget" className="num">
        {amount(deal.budgetPaise)}
      </td>
      <td data-label="Creator amount" className="num">
        {amount(deal.creatorAmountPaise, 'total')}
      </td>
      <td data-label="Advance" className="num">
        {amount(deal.advancePaise, 'advance')}
      </td>
      <td data-label="Final" className="num">
        {amount(deal.finalPaise, 'final')}
      </td>
      <td data-label="ValueSkins fee" className="num">
        {amount(deal.commissionBasePaise)}
      </td>
      <td data-label="GST" className="num">
        {amount(deal.commissionGstPaise)}
      </td>
      <td data-label="Brand paid" className="num">
        {amount(deal.commissionTotalPaise)}
      </td>
      <td data-label="Razorpay fee" className="num">
        <DealRazorpayAmount
          paise={deal.razorpayFeePaise}
          unavailable={deal.razorpayFeeUnavailable}
        />
      </td>
      <td data-label="Net" className="num">
        <DealRazorpayAmount paise={deal.netPaise} unavailable={deal.razorpayFeeUnavailable} />
      </td>
      <td data-label="Created">{formatDate(deal.createdAt)}</td>
      <td data-label="Published">{day(deal.publishedAt)}</td>
      <td data-label="Confirmed">{day(deal.confirmedAt)}</td>
      <td data-label="Fee paid">{day(deal.commissionPaidAt)}</td>
      <td data-label="Advance confirmed">{day(deal.advancePaidAt)}</td>
      <td data-label="Completed">{day(deal.completedAt)}</td>
      <td data-label="Invoices">
        {deal.invoices.length ? (
          <div className="owner-cell-lines">
            {deal.invoices.map((i) => (
              <span key={i.number}>
                <span className="c-ink-2">{OWNER_INVOICE_LABEL[i.kind] ?? i.kind}</span>{' '}
                <span className="t-mono">{i.number}</span>
              </span>
            ))}
          </div>
        ) : (
          <span className="c-ink-3">None</span>
        )}
      </td>
      <td data-label="Totals">
        <VisibilityButton deal={deal} />
      </td>
    </tr>
  );
}

const HEADINGS = [
  'Deal',
  'Status',
  'Brand',
  'Creator',
  'Applications',
  'Budget',
  'Creator amount',
  'Advance',
  'Final',
  'ValueSkins fee',
  'GST',
  'Brand paid',
  'Razorpay fee',
  'Net',
  'Created',
  'Published',
  'Confirmed',
  'Fee paid',
  'Advance confirmed',
  'Completed',
  'Invoices',
  'Totals',
];

/** One filter's pages; it is mounted afresh for every filter, so paging starts on page 1. */
function OwnerDealsTable({ filter }: { filter: OwnerDealFilter }) {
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
  if (data.items.length === 0) {
    return (
      <p className="owner-panel owner-empty">
        {filtered ? 'No deals match these filters' : 'No deals yet'}
      </p>
    );
  }
  return (
    <div className="owner-deals">
      <div className="dt-wrap owner-deals-wrap" tabIndex={0} role="region" aria-label="Deals table">
        <table className="dt dt-stack">
          <thead>
            <tr>
              {HEADINGS.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.items.map((deal) => (
              <Row key={deal.id} deal={deal} />
            ))}
          </tbody>
        </table>
      </div>
      <Pager
        page={pages.page}
        summary={`${formatCount(data.total)} ${data.total === 1 ? 'deal' : 'deals'}`}
        nextCursor={data.nextCursor}
        noun="deals"
        onPrev={pages.prev}
        onNext={pages.next}
      />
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
      <div className="owner-section-head">
        <h2 id="owner-deals-heading" className="hm-h3">
          Every deal
        </h2>
        <p className="hm-small">
          By the date the deal was created. Dates in India Standard Time. Drafts included, newest
          first.
        </p>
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
