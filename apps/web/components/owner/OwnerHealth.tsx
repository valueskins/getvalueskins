'use client';

import type { OwnerBarterAlertRow, OwnerDateRange, OwnerHealthResponse } from '@valueskins/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { at } from '@/lib/dealView';
import { formatCount, formatDate } from '@/lib/format';
import { OwnerDealLink } from './OwnerDealLink';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { CreatorMoney } from './OwnerMoney';
import { useOwnerHealth } from './ownerApi';
import { ownerDealHref } from './ownerRange';
import { DataTable, type DataColumn } from './ui/DataTable';
import { InfoTip } from './ui/InfoTip';

const PROVIDER_LABEL: Record<string, string> = {
  resend: 'Resend',
  brevo: 'Brevo',
  console: 'Console (not sent)',
};

export function providerLabel(provider: string | null): string {
  return provider === null ? 'Not recorded' : (PROVIDER_LABEL[provider] ?? provider);
}

/** "DEAL_CONFIRMED" as "Deal confirmed". */
export function templateLabel(template: string): string {
  const words = template.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const ALL_TYPES =
  'All deal types. A webhook event is not tied to a deal, so hidden deals cannot be left out.';
const RIGHT_NOW = 'Right now, whatever the range.';

/** One check of the Health tab (SPEC 12a): its count and, when there is a problem, its rows. */
export interface HealthCheck {
  key: string;
  title: string;
  info: string;
  count: number;
  /** How many rows the API sent; fewer than `count` adds a "newest" line. */
  shown: number;
  table: ReactNode;
}

type Keyed<T> = T & { rowKey: string };

/** Rows of a check with a key each: one deal can have more than one failed payment. */
function keyed<T extends object>(rows: T[]): Keyed<T>[] {
  return rows.map((row, i) => ({ ...row, rowKey: String(i) }));
}

function grey(text: string) {
  return <span className="c-ink-3">{text}</span>;
}

const dealColumn = <T extends { shortId: string }>(): DataColumn<T> => ({
  key: 'deal',
  header: 'Deal',
  render: (r) => <span className="t-mono">{r.shortId}</span>,
});

const BARTER_COLUMNS: DataColumn<Keyed<OwnerBarterAlertRow>>[] = [
  {
    key: 'deal',
    header: 'Deal',
    render: (r) => (
      <div className="owner-cell-lines min-w-0">
        <span className="owner-cell-title">{r.title ?? 'Untitled draft'}</span>
        <span className="c-ink-3 t-small t-mono">{r.shortId}</span>
      </div>
    ),
  },
  {
    key: 'people',
    header: 'Brand to creator',
    render: (r) => (
      <span>
        {at(r.brandUsername)} <span className="c-ink-3">to</span>{' '}
        {r.creatorUsername ? at(r.creatorUsername) : grey('no creator yet')}
      </span>
    ),
  },
  { key: 'since', header: 'Since', render: (r) => formatDate(r.startedAt) },
];

/** Every check in its order, from the health response, each defined once (SPEC 12a). */
export function healthChecks(
  data: OwnerHealthResponse,
  openDeal: (id: string) => void,
): HealthCheck[] {
  const { openDisputes, failedPayments, notReceived, failedEmails, webhooks } = data;
  const errors = keyed(webhooks.rows.filter((r) => r.state === 'ERROR'));
  const notProcessed = keyed(webhooks.rows.filter((r) => r.state === 'NOT_PROCESSED'));
  const webhookColumns: DataColumn<(typeof errors)[number]>[] = [
    {
      key: 'event',
      header: 'Event',
      render: (r) => <span className="t-mono owner-cell-email">{r.id}</span>,
    },
    { key: 'type', header: 'Type', render: (r) => r.eventType },
    { key: 'received', header: 'Received', render: (r) => formatDate(r.receivedAt) },
  ];
  const onDeal = (r: { dealId: string }) => openDeal(r.dealId);
  const label = (r: { shortId: string }) => `Open deal ${r.shortId}`;
  const barter = (
    key: string,
    title: string,
    info: string,
    section: OwnerHealthResponse['shippingOverdue'],
  ): HealthCheck => ({
    key,
    title,
    info: `${info} ${RIGHT_NOW} Products deals only.`,
    count: section.total,
    shown: section.rows.length,
    table: (
      <DataTable
        caption={title}
        columns={BARTER_COLUMNS}
        rows={keyed(section.rows)}
        rowKey={(r) => r.rowKey}
        onRowClick={onDeal}
        rowLabel={label}
        emptyText="None"
      />
    ),
  });

  return [
    {
      key: 'disputes',
      title: 'Open disputes',
      info: `Disputes still open. ${RIGHT_NOW}`,
      count: openDisputes.total,
      shown: openDisputes.rows.length,
      table: (
        <DataTable
          caption="Open disputes"
          columns={[
            dealColumn(),
            { key: 'subject', header: 'Subject', render: (r) => r.subject },
            { key: 'raised', header: 'Raised', render: (r) => formatDate(r.raisedAt) },
          ]}
          rows={keyed(openDisputes.rows)}
          rowKey={(r) => r.rowKey}
          onRowClick={onDeal}
          rowLabel={label}
          emptyText="None"
        />
      ),
    },
    {
      key: 'failed-payments',
      title: 'Failed fee payments',
      info: 'Fee payments that failed in the range: a declined attempt the brand may retry, or a duplicate payment to refund by hand. The reason tells them apart.',
      count: failedPayments.total,
      shown: failedPayments.rows.length,
      table: (
        <DataTable
          caption="Failed fee payments"
          columns={[
            dealColumn(),
            {
              key: 'amount',
              header: 'Amount',
              numeric: true,
              render: (r) => <Money paise={r.amountPaise} />,
            },
            { key: 'reason', header: 'Reason', render: (r) => r.reason ?? grey('None given') },
            { key: 'failed', header: 'Failed', render: (r) => formatDate(r.failedAt) },
          ]}
          rows={keyed(failedPayments.rows)}
          rowKey={(r) => r.rowKey}
          onRowClick={onDeal}
          rowLabel={label}
          emptyText="None"
        />
      ),
    },
    {
      key: 'not-received',
      title: 'Not received payments',
      info: 'Payments from a brand that the creator marked Not received in the range, counted by the day they were marked.',
      count: notReceived.total,
      shown: notReceived.rows.length,
      table: (
        <DataTable
          caption="Not received payments"
          columns={[
            dealColumn(),
            {
              key: 'stage',
              header: 'Stage',
              render: (r) => (r.stage === 'ADVANCE' ? 'Advance' : 'Final'),
            },
            {
              key: 'amount',
              header: 'Amount',
              numeric: true,
              render: (r) => <CreatorMoney paise={r.amountPaise} />,
            },
            { key: 'reason', header: 'Reason', render: (r) => r.reason ?? grey('None given') },
            { key: 'marked', header: 'Marked', render: (r) => formatDate(r.markedAt) },
          ]}
          rows={keyed(notReceived.rows)}
          rowKey={(r) => r.rowKey}
          onRowClick={onDeal}
          rowLabel={label}
          emptyText="None"
        />
      ),
    },
    {
      key: 'failed-emails',
      title: 'Failed emails',
      info: 'Emails that could not be sent in the range, by provider. An email with no deal, such as a sign-in code, is counted too.',
      count: failedEmails.total,
      shown: failedEmails.rows.length,
      table: (
        <>
          <p className="owner-check-note">
            By provider:{' '}
            {failedEmails.byProvider
              .map((p) => `${providerLabel(p.provider)} ${formatCount(p.count)}`)
              .join(', ')}
          </p>
          <DataTable
            caption="Failed emails"
            columns={[
              { key: 'email', header: 'Email', render: (r) => templateLabel(r.template) },
              { key: 'provider', header: 'Provider', render: (r) => providerLabel(r.provider) },
              {
                key: 'deal',
                header: 'Deal',
                render: (r) =>
                  r.dealId && r.shortId ? (
                    <OwnerDealLink id={r.dealId}>{r.shortId}</OwnerDealLink>
                  ) : (
                    grey('No deal')
                  ),
              },
              { key: 'date', header: 'Date', render: (r) => formatDate(r.createdAt) },
            ]}
            rows={keyed(failedEmails.rows)}
            rowKey={(r) => r.rowKey}
            emptyText="None"
          />
        </>
      ),
    },
    {
      key: 'webhook-errors',
      title: 'Webhook errors',
      info: `Razorpay events received in the range that failed. ${ALL_TYPES}`,
      count: webhooks.withError,
      shown: errors.length,
      table: (
        <DataTable
          caption="Webhook errors"
          columns={webhookColumns}
          rows={errors}
          rowKey={(r) => r.rowKey}
          emptyText="None"
        />
      ),
    },
    {
      key: 'webhooks-not-processed',
      title: 'Webhook events not processed',
      info: `Razorpay events received in the range more than 2 minutes ago and never handled. ${ALL_TYPES}`,
      count: webhooks.neverProcessed,
      shown: notProcessed.length,
      table: (
        <DataTable
          caption="Webhook events not processed"
          columns={webhookColumns}
          rows={notProcessed}
          rowKey={(r) => r.rowKey}
          emptyText="None"
        />
      ),
    },
    barter(
      'shipping-overdue',
      'Shipping overdue',
      'Products deals past their ship-by day with no shipment waiting or received.',
      data.shippingOverdue,
    ),
    barter(
      'products-not-received',
      'Products not received',
      'Deals whose latest shipment the creator marked not received.',
      data.productsNotReceived,
    ),
    barter(
      'returns-not-received',
      'Returns not received back',
      'Deals whose latest return the brand marked not received back.',
      data.returnsNotReceived,
    ),
    barter(
      'address-missing',
      'Address missing after a day',
      'Products deals more than a day after the fee was paid with no shipping address saved.',
      data.addressMissing,
    ),
  ];
}

/** "8 other checks are fine", or "1 other check is fine". */
export function fineLine(count: number): string {
  return count === 1 ? '1 other check is fine' : `${formatCount(count)} other checks are fine`;
}

function ProblemCard({ check }: { check: HealthCheck }) {
  return (
    <section className="owner-check-card" aria-labelledby={`owner-check-${check.key}`}>
      <div className="owner-check-head">
        <h2 id={`owner-check-${check.key}`} className="owner-chart-title">
          {check.title}
          <InfoTip label={check.title}>{check.info}</InfoTip>
        </h2>
        <p className="owner-check-count">{formatCount(check.count)}</p>
      </div>
      {check.table}
      {check.shown < check.count ? (
        <p className="owner-check-note">
          Showing the newest {formatCount(check.shown)} of {formatCount(check.count)}.
        </p>
      ) : null}
    </section>
  );
}

/** Nothing wrong: one large "All clear" card and every check with a tick and 0. */
function AllClearCard({ checks }: { checks: HealthCheck[] }) {
  return (
    <section className="owner-allclear-card" aria-label="All clear">
      <p className="owner-allclear-big">
        <span className="owner-allclear-tick" aria-hidden="true">
          ✓
        </span>
        All clear
      </p>
      <ul className="owner-checklist">
        {checks.map((c) => (
          <li key={c.key}>
            <span className="owner-allclear-tick" aria-hidden="true">
              ✓
            </span>
            <span>{c.title}</span>
            <span className="owner-checklist-count">0</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The Health tab (SPEC 12a): one card for each check with a problem and one line for the rest, or
 * one "All clear" card when nothing is wrong. Open disputes and the barter alerts are right now;
 * the other checks are for the range.
 */
export function OwnerHealth({ range }: { range: OwnerDateRange | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const query = useOwnerHealth(range);
  useOwnerSessionExpiry(query.error);
  if (query.isError) {
    return (
      <LoadError
        title="We could not load platform health"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data) {
    return (
      <div
        className="owner-chart-card"
        role="status"
        aria-busy="true"
        aria-label="Loading platform health"
      >
        <div className="owner-skeleton-block" />
      </div>
    );
  }
  const checks = healthChecks(query.data, (id) => router.push(ownerDealHref(id, params)));
  const problems = checks.filter((c) => c.count > 0);
  if (problems.length === 0) return <AllClearCard checks={checks} />;
  const fine = checks.length - problems.length;
  return (
    <>
      {problems.map((c) => (
        <ProblemCard key={c.key} check={c} />
      ))}
      {fine > 0 ? (
        <p className="owner-fine-line">
          <span className="owner-allclear-tick" aria-hidden="true">
            ✓
          </span>
          {fineLine(fine)}
        </p>
      ) : null}
    </>
  );
}
