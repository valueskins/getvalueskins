'use client';

import {
  OWNER_HEALTH_ROWS_SHOWN,
  type OwnerDateRange,
  type OwnerHealthResponse,
} from '@valueskins/shared';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatCount, formatDate } from '@/lib/format';
import { OwnerDealLink } from './OwnerDealLink';
import { InfoTip } from './ui/InfoTip';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { useOwnerHealth } from './ownerApi';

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

function Card({ label, hint, value }: { label: string; hint: string; value: number }) {
  return (
    <div className="owner-card">
      <dt className="owner-card-label">{label}</dt>
      <dd className="owner-card-value hm-num">{formatCount(value)}</dd>
      <dd className="hm-small">{hint}</dd>
    </div>
  );
}

function DealLink({ id, shortId }: { id: string; shortId: string }) {
  return <OwnerDealLink id={id}>{shortId}</OwnerDealLink>;
}

/** A small table of the newest rows of one list, and a line when the list is longer than that. */
function List({
  title,
  total,
  shown,
  headings,
  info,
  children,
}: {
  title: string;
  /** A small tooltip beside the heading, for a list the deal type filter does not narrow. */
  info?: string;
  total: number;
  shown: number;
  headings: string[];
  children: React.ReactNode;
}) {
  if (total === 0) return null;
  return (
    <div className="owner-people">
      <h3 className="hm-h3 owner-heading-tip">
        {title}
        {info ? <InfoTip label={title}>{info}</InfoTip> : null}
      </h3>
      <div
        className="dt-wrap owner-deals-wrap"
        tabIndex={0}
        role="region"
        aria-label={`${title} table`}
      >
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
          <tbody>{children}</tbody>
        </table>
      </div>
      {total > shown ? (
        <p className="hm-small">
          Showing the newest {formatCount(shown)} of {formatCount(total)}.
        </p>
      ) : null}
    </div>
  );
}

function Lists({ data }: { data: OwnerHealthResponse }) {
  const { openDisputes, failedPayments, notReceived, failedEmails, webhooks } = data;
  const webhookTotal = webhooks.withError + webhooks.neverProcessed;
  return (
    <>
      <List
        title="Open disputes"
        total={openDisputes.total}
        shown={openDisputes.rows.length}
        headings={['Deal', 'Subject', 'Raised']}
      >
        {openDisputes.rows.map((r) => (
          <tr key={r.dealId}>
            <td data-label="Deal">
              <DealLink id={r.dealId} shortId={r.shortId} />
            </td>
            <td data-label="Subject">{r.subject}</td>
            <td data-label="Raised">{formatDate(r.raisedAt)}</td>
          </tr>
        ))}
      </List>
      <List
        title="Failed fee payments"
        total={failedPayments.total}
        shown={failedPayments.rows.length}
        headings={['Deal', 'Amount', 'Reason', 'Failed']}
      >
        {failedPayments.rows.map((r, i) => (
          <tr key={`${r.dealId}-${i}`}>
            <td data-label="Deal">
              <DealLink id={r.dealId} shortId={r.shortId} />
            </td>
            <td data-label="Amount" className="num">
              <Money paise={r.amountPaise} />
            </td>
            <td data-label="Reason">{r.reason ?? <span className="c-ink-3">None given</span>}</td>
            <td data-label="Failed">{formatDate(r.failedAt)}</td>
          </tr>
        ))}
      </List>
      <List
        title="Payments marked Not received"
        total={notReceived.total}
        shown={notReceived.rows.length}
        headings={['Deal', 'Stage', 'Amount', 'Reason', 'Marked']}
      >
        {notReceived.rows.map((r, i) => (
          <tr key={`${r.dealId}-${i}`}>
            <td data-label="Deal">
              <DealLink id={r.dealId} shortId={r.shortId} />
            </td>
            <td data-label="Stage">{r.stage === 'ADVANCE' ? 'Advance' : 'Final'}</td>
            <td data-label="Amount" className="num">
              <Money paise={r.amountPaise} creator={r.stage === 'ADVANCE' ? 'advance' : 'final'} />
            </td>
            <td data-label="Reason">{r.reason ?? <span className="c-ink-3">None given</span>}</td>
            <td data-label="Marked">{formatDate(r.markedAt)}</td>
          </tr>
        ))}
      </List>
      {failedEmails.total > 0 ? (
        <div className="owner-people">
          <h3 className="hm-h3">Failed emails by provider</h3>
          <div
            className="owner-table-wrap"
            role="region"
            aria-label="Failed emails by provider"
            tabIndex={0}
          >
            <table className="owner-table">
              <thead>
                <tr>
                  <th scope="col">Provider</th>
                  <th scope="col" className="num">
                    Failed emails
                  </th>
                </tr>
              </thead>
              <tbody>
                {failedEmails.byProvider.map((p) => (
                  <tr key={p.provider ?? 'none'}>
                    <th scope="row">{providerLabel(p.provider)}</th>
                    <td className="num hm-num">{formatCount(p.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <List
        title="Failed emails"
        total={failedEmails.total}
        shown={failedEmails.rows.length}
        headings={['Email', 'Provider', 'Deal', 'Date']}
      >
        {failedEmails.rows.map((r) => (
          <tr key={r.id}>
            <td data-label="Email">{templateLabel(r.template)}</td>
            <td data-label="Provider">{providerLabel(r.provider)}</td>
            <td data-label="Deal">
              {r.dealId && r.shortId ? (
                <DealLink id={r.dealId} shortId={r.shortId} />
              ) : (
                <span className="c-ink-3">No deal</span>
              )}
            </td>
            <td data-label="Date">{formatDate(r.createdAt)}</td>
          </tr>
        ))}
      </List>
      <List
        title="Webhook events"
        info="All deal types"
        total={webhookTotal}
        shown={webhooks.rows.length}
        headings={['Event', 'Type', 'State', 'Received']}
      >
        {webhooks.rows.map((r) => (
          <tr key={r.id}>
            <td data-label="Event">
              <span className="t-mono owner-cell-email">{r.id}</span>
            </td>
            <td data-label="Type">{r.eventType}</td>
            <td data-label="State">{r.state === 'ERROR' ? 'Error' : 'Never processed'}</td>
            <td data-label="Received">{formatDate(r.receivedAt)}</td>
          </tr>
        ))}
      </List>
    </>
  );
}

/**
 * Platform health (SPEC 12a): what went wrong in the range. Open disputes are always right now.
 * Webhook events are not tied to a deal, so hidden deals cannot be left out of them.
 */
export function OwnerHealth({ range }: { range: OwnerDateRange | null }) {
  const query = useOwnerHealth(range);
  useOwnerSessionExpiry(query.error);
  const data = query.data;
  return (
    <section className="owner-section" aria-labelledby="owner-health-heading">
      <div className="owner-section-head">
        <h2 id="owner-health-heading" className="hm-h3">
          Platform health
        </h2>
        <p className="hm-small">
          By the date it happened. Dates in India Standard Time. Open disputes are always right now.
          Hidden deals are left out, except from webhook events, which are not tied to a deal.
        </p>
      </div>
      {query.isError ? (
        <LoadError
          title="We could not load platform health"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : !data ? (
        <div
          className="owner-cards"
          role="status"
          aria-busy="true"
          aria-label="Loading platform health"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="owner-card">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-2 h-7 w-1/2" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <dl className="owner-cards">
            <Card
              label="Open disputes"
              hint="Right now, not the range"
              value={data.openDisputes.total}
            />
            <Card
              label="Failed fee payments"
              hint="A fee payment that failed, or a duplicate to refund"
              value={data.failedPayments.total}
            />
            <Card
              label="Marked Not received"
              hint="Creators who said a payment did not arrive"
              value={data.notReceived.total}
            />
            <Card
              label="Failed emails"
              hint="Emails that could not be sent"
              value={data.failedEmails.total}
            />
            <Card
              label="Webhook events with an error"
              hint={`Razorpay events that failed (newest ${OWNER_HEALTH_ROWS_SHOWN} listed)`}
              value={data.webhooks.withError}
            />
            <Card
              label="Webhook events never processed"
              hint="Received over 2 minutes ago, not handled"
              value={data.webhooks.neverProcessed}
            />
          </dl>
          <Lists data={data} />
        </>
      )}
    </section>
  );
}
