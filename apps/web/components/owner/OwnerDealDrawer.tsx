'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  DEAL_KIND_LABELS,
  formatInr,
  type AdminEmail,
  type DisputeView,
  type OwnerDealDetailResponse,
  type OwnerDealRow,
  type ReturnView,
  type ShipmentView,
} from '@valueskins/shared';
import { useState, type ReactNode } from 'react';
import { DisputeBadge, FeePaymentList, roleWord } from '@/components/admin/AdminDealPage';
import { PaymentRecord } from '@/components/deal/PaymentRecord';
import { ActivityTimeline } from '@/components/deal/Sections';
import { StatusBadge } from '@/components/deal/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Badge, type BadgeKind } from '@/components/ui/Callout';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/errors';
import { formatFullDayTime } from '@/lib/dealFormat';
import { at } from '@/lib/dealView';
import { formatCount, formatDate } from '@/lib/format';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { CreatorMoney, DealRazorpayAmount } from './OwnerMoney';
import { ownerKeys, useOwnerDeal } from './ownerApi';
import { OWNER_KIND_SHORT } from './ownerRange';

type Detail = OwnerDealDetailResponse;

const INVOICE_LABEL = {
  COMMISSION_TAX_INVOICE: 'Tax invoice for the fee',
  ADVANCE_PAYMENT_RECORD: 'Advance payment record',
  FINAL_PAYMENT_RECORD: 'Final payment record',
} as const;

function when(value: string | null) {
  return value ? formatFullDayTime(value) : 'Not yet';
}

function amount(paise: number | null) {
  return paise === null ? 'Not set' : <Money paise={paise} />;
}

/** A `YYYY-MM-DD` India Standard Time date as "30 Sep 2026". */
function day(date: string): string {
  return formatDate(`${date}T12:00:00+05:30`);
}

/**
 * One group of the drawer, under a small heading (docs/DESIGN.md section 5.13). In the deal drawer
 * the groups sit under the deal's title (an h3), so they are h4; the people drawers have no such
 * title, so they pass `level` 3 and the headings never skip a level.
 */
export function Group({
  title,
  level = 4,
  children,
}: {
  title: string;
  level?: 3 | 4;
  children: ReactNode;
}) {
  const Heading = level === 3 ? 'h3' : 'h4';
  return (
    <section className="owner-dgroup" aria-label={title}>
      <Heading className="owner-dgroup-title">{title}</Heading>
      {children}
    </section>
  );
}

export function Facts({ children }: { children: ReactNode }) {
  return <dl className="kv owner-dgroup-kv">{children}</dl>;
}

/**
 * Hide from totals, or Show again for a hidden deal (SPEC 12a). Both reload every number, the
 * lists and this deal.
 */
export function VisibilityButton({ deal }: { deal: OwnerDealRow }) {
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

function People({ deal }: { deal: Detail['deal'] }) {
  return (
    <Group title="People">
      <Facts>
        <dt>Brand</dt>
        <dd>
          {at(deal.brand.username)}
          {deal.brand.name ? `, ${deal.brand.name}` : ''}
        </dd>
        <dt>Billing name</dt>
        <dd>{deal.brand.billingName ?? 'None'}</dd>
        <dt>GSTIN</dt>
        <dd>
          <span className="t-mono">{deal.brand.gstin ?? 'None'}</span>
        </dd>
        <dt>Creator</dt>
        <dd>
          {deal.creator
            ? `${at(deal.creator.username)}${deal.creator.name ? `, ${deal.creator.name}` : ''}`
            : 'None yet'}
        </dd>
        <dt>Applications</dt>
        <dd>{formatCount(deal.applicationCount)}</dd>
      </Facts>
    </Group>
  );
}

/** The deal's money, from its frozen breakdown. A barter deal has one payment and no advance. */
function MoneyGroup({ deal }: { deal: Detail['deal'] }) {
  const barter = deal.kind !== 'PAID';
  const creator = (paise: number | null) =>
    paise === null ? 'Not set' : <CreatorMoney paise={paise} />;
  return (
    <Group title="Money">
      <Facts>
        <dt>Deal value</dt>
        <dd>{amount(deal.budgetPaise)}</dd>
        {barter ? (
          <>
            <dt>Money for the creator</dt>
            <dd>{deal.creatorAmountPaise === 0 ? 'None' : creator(deal.creatorAmountPaise)}</dd>
          </>
        ) : (
          <>
            <dt>Creator amount</dt>
            <dd>{creator(deal.creatorAmountPaise)}</dd>
            <dt>Advance</dt>
            <dd>{creator(deal.advancePaise)}</dd>
            <dt>Final</dt>
            <dd>{creator(deal.finalPaise)}</dd>
          </>
        )}
        <dt>ValueSkins fee</dt>
        <dd>{amount(deal.commissionBasePaise)}</dd>
        <dt>GST</dt>
        <dd>{amount(deal.commissionGstPaise)}</dd>
        <dt>Brand paid ValueSkins</dt>
        <dd>{amount(deal.commissionTotalPaise)}</dd>
        <dt>Razorpay fee</dt>
        <dd>
          <DealRazorpayAmount
            paise={deal.razorpayFeePaise}
            unavailable={deal.razorpayFeeUnavailable}
          />
        </dd>
        <dt>Net to ValueSkins</dt>
        <dd>
          <DealRazorpayAmount paise={deal.netPaise} unavailable={deal.razorpayFeeUnavailable} />
        </dd>
        <dt>Invoices</dt>
        <dd>
          {deal.invoices.length
            ? deal.invoices.map((i) => (
                <span key={i.number} className="block">
                  {`${barter && i.kind === 'FINAL_PAYMENT_RECORD' ? 'Payment record' : INVOICE_LABEL[i.kind]}: `}
                  <span className="t-mono">{i.number}</span>
                </span>
              ))
            : 'None'}
        </dd>
      </Facts>
    </Group>
  );
}

function Dates({ deal }: { deal: Detail['deal'] }) {
  return (
    <Group title="Dates">
      <Facts>
        <dt>Created</dt>
        <dd>{when(deal.createdAt)}</dd>
        <dt>Published</dt>
        <dd>{when(deal.publishedAt)}</dd>
        <dt>Confirmed</dt>
        <dd>{when(deal.confirmedAt)}</dd>
        <dt>Fee paid</dt>
        <dd>{when(deal.commissionPaidAt)}</dd>
        {deal.kind === 'PAID' ? (
          <>
            <dt>Advance confirmed</dt>
            <dd>{when(deal.advancePaidAt)}</dd>
          </>
        ) : null}
        <dt>Completed</dt>
        <dd>{when(deal.completedAt)}</dd>
        {deal.hiddenAt ? (
          <>
            <dt>Hidden from totals</dt>
            <dd>{when(deal.hiddenAt)}</dd>
          </>
        ) : null}
      </Facts>
    </Group>
  );
}

const SHIPMENT_STATUS: Record<ShipmentView['status'], [BadgeKind, string]> = {
  AWAITING_CONFIRMATION: ['wait', 'Waiting for the creator'],
  RECEIVED: ['ok', 'Received'],
  NOT_RECEIVED: ['error', 'Not received'],
};

const RETURN_STATUS: Record<ReturnView['status'], [BadgeKind, string]> = {
  AWAITING_CONFIRMATION: ['wait', 'Waiting for the brand'],
  RETURNED: ['ok', 'Returned'],
  NOT_RECEIVED: ['error', 'Not received back'],
};

/** A shipment or a return: courier, tracking id, its times and where it stands. */
function TrackRecord({
  courier,
  trackingId,
  recordedAt,
  doneLabel,
  doneAt,
  disputedAt,
  disputeReason,
  badge,
}: {
  courier: string;
  trackingId: string;
  recordedAt: string;
  doneLabel: string;
  doneAt: string | null;
  disputedAt: string | null;
  disputeReason: string | null;
  badge: [BadgeKind, string];
}) {
  return (
    <div className="owner-track">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {courier}, <span className="t-mono">{trackingId}</span>
        </span>
        <Badge kind={badge[0]}>{badge[1]}</Badge>
      </div>
      <p className="rec-sub">Recorded {formatFullDayTime(recordedAt)}</p>
      {doneAt ? (
        <p className="rec-sub">
          {doneLabel} {formatFullDayTime(doneAt)}
        </p>
      ) : null}
      {disputedAt ? (
        <p className="rec-sub">
          Marked not received {formatFullDayTime(disputedAt)}
          {disputeReason ? `: ${disputeReason}` : ''}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A barter deal's terms and where shipping stands (SPEC 12a). The retail price is information
 * only, never money. The address is only ever initials, city and state.
 */
function BarterGroup({ detail }: { detail: Detail }) {
  const { deal, barter } = detail;
  const products = deal.kind === 'BARTER_PRODUCTS';
  const masked = detail.shippingAddress?.masked ?? null;
  return (
    <Group title="Barter">
      <Facts>
        <dt>Type</dt>
        <dd>{DEAL_KIND_LABELS[deal.kind]}</dd>
        {products ? (
          <>
            <dt>Keep or return</dt>
            <dd>
              {deal.productDisposition === 'RETURN'
                ? 'The creator returns the products'
                : 'The creator keeps the products'}
            </dd>
            <dt>Products</dt>
            <dd>
              {detail.products.length
                ? detail.products.map((p, i) => (
                    <span key={`${p.name}-${i}`} className="block">
                      {p.name}, {formatCount(p.quantity)}
                    </span>
                  ))
                : 'None'}
            </dd>
            <dt>Retail price (information only)</dt>
            <dd>
              {detail.productValueInformation
                ? formatInr(detail.productValueInformation.retailPricePaise)
                : 'Not set'}
            </dd>
            <dt>Courier partner</dt>
            <dd>{barter?.courierPartner ?? 'Not set'}</dd>
            <dt>Ship within</dt>
            <dd>
              {barter?.shipWithinDays == null
                ? 'Not set'
                : `${formatCount(barter.shipWithinDays)} days of the address`}
            </dd>
            <dt>Content due</dt>
            <dd>
              {barter?.contentDueDays == null
                ? 'Not set'
                : `${formatCount(barter.contentDueDays)} days after the products arrive`}
            </dd>
            <dt>Ship by</dt>
            <dd>
              {barter?.shipByDate
                ? day(barter.shipByDate)
                : 'Set when the creator adds the address'}
              {barter?.shippingOverdue ? (
                <>
                  {' '}
                  <Badge kind="error">Shipping overdue</Badge>
                </>
              ) : null}
            </dd>
            <dt>Address</dt>
            <dd>
              {masked
                ? `${masked.recipientInitials}, ${masked.city}, ${masked.state}`
                : 'Not entered yet'}
            </dd>
          </>
        ) : null}
      </Facts>
      {products ? (
        <>
          <h5 className="owner-dgroup-sub">Shipments</h5>
          {detail.shipments.length ? (
            detail.shipments.map((s) => (
              <TrackRecord
                key={s.id}
                courier={s.courierName}
                trackingId={s.trackingId}
                recordedAt={s.recordedAt}
                doneLabel="Received"
                doneAt={s.receivedAt}
                disputedAt={s.disputedAt}
                disputeReason={s.disputeReason}
                badge={SHIPMENT_STATUS[s.status]}
              />
            ))
          ) : (
            <p className="owner-dgroup-empty">No shipment recorded yet.</p>
          )}
          {deal.productDisposition === 'RETURN' ? (
            <>
              <h5 className="owner-dgroup-sub">Returns</h5>
              {detail.returns.length ? (
                detail.returns.map((r) => (
                  <TrackRecord
                    key={r.id}
                    courier={r.courierName}
                    trackingId={r.trackingId}
                    recordedAt={r.recordedAt}
                    doneLabel="Returned"
                    doneAt={r.returnedAt}
                    disputedAt={r.disputedAt}
                    disputeReason={r.disputeReason}
                    badge={RETURN_STATUS[r.status]}
                  />
                ))
              ) : (
                <p className="owner-dgroup-empty">No return recorded yet.</p>
              )}
            </>
          ) : null}
        </>
      ) : null}
    </Group>
  );
}

function Payments({ detail }: { detail: Detail }) {
  return (
    <Group title="Payments">
      <h5 className="owner-dgroup-sub">ValueSkins fee</h5>
      <FeePaymentList payments={detail.payments} />
      <h5 className="owner-dgroup-sub">UPI records</h5>
      {detail.directPayments.length ? (
        detail.directPayments.map((r) => (
          <PaymentRecord
            key={r.id}
            record={r}
            viewer="other"
            barter={detail.deal.kind !== 'PAID'}
          />
        ))
      ) : (
        <p className="owner-dgroup-empty">No UPI payments recorded yet.</p>
      )}
      <p className="owner-dgroup-note">
        Paid directly by the brand to the creator by UPI. ValueSkins did not receive or hold this
        money.
      </p>
    </Group>
  );
}

function Content({ detail }: { detail: Detail }) {
  const links = detail.contentUploads;
  return (
    <Group title="Content">
      {links.length ? (
        links.map((l, i) => (
          <div key={`${l.link}-${i}`} className="owner-track">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <a
                href={l.link}
                target="_blank"
                rel="noreferrer"
                className="owner-content-link t-mono t-small block truncate"
              >
                {l.link}
              </a>
              {l.link === detail.contentLink ? <Badge kind="progress">Latest</Badge> : null}
            </div>
            <p className="rec-sub">Shared {formatFullDayTime(l.uploadedAt)}</p>
          </div>
        ))
      ) : (
        <p className="owner-dgroup-empty">No content shared.</p>
      )}
    </Group>
  );
}

function Disputes({ disputes }: { disputes: DisputeView[] }) {
  return (
    <Group title="Disputes">
      {disputes.length ? (
        disputes.map((d) => (
          <div key={d.id} className="owner-track">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{d.subject}</p>
              <DisputeBadge dispute={d} />
            </div>
            <p className="rec-sub">
              Raised by {at(d.raisedBy.username)}, {roleWord(d.raisedBy.role)}, on{' '}
              {formatFullDayTime(d.createdAt)}
            </p>
            <div className="quote text-[14px] leading-[21px]">{d.description}</div>
            {d.resolution ? (
              <p className="t-small">
                <span className="font-medium">Resolution:</span> {d.resolution}
              </p>
            ) : null}
          </div>
        ))
      ) : (
        <p className="owner-dgroup-empty">No disputes on this deal.</p>
      )}
    </Group>
  );
}

const EMAIL_STATUS = {
  SENT: ['ok', 'Sent'],
  QUEUED: ['wait', 'Queued'],
  FAILED: ['error', 'Failed'],
} as const;

function Emails({ emails }: { emails: AdminEmail[] }) {
  return (
    <Group title="Emails">
      {emails.length ? (
        emails.map((e) => {
          const [kind, text] = EMAIL_STATUS[e.status as keyof typeof EMAIL_STATUS] ?? [
            'wait',
            e.status,
          ];
          return (
            <details key={e.id} className="owner-email owner-track">
              <summary className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="t-small font-medium block">{e.subject}</span>
                  <span className="rec-sub block">
                    To {e.toEmail}, {formatFullDayTime(e.sentAt ?? e.createdAt)}
                  </span>
                </span>
                <Badge kind={kind}>{text}</Badge>
              </summary>
              <pre className="owner-email-body">{e.bodyText}</pre>
            </details>
          );
        })
      ) : (
        <p className="owner-dgroup-empty">No emails sent for this deal.</p>
      )}
    </Group>
  );
}

function OwnerDealView({ detail }: { detail: Detail }) {
  const { deal } = detail;
  return (
    <div className="owner-deal">
      <div className="owner-deal-head">
        <p className="t-mono hm-small">{deal.shortId}</p>
        <h3 className="owner-deal-title">{deal.title ?? 'Untitled draft'}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={deal.status} />
          <span className="owner-kind-badge">{OWNER_KIND_SHORT[deal.kind]}</span>
          {deal.hidden ? <span className="hm-small">Hidden from totals</span> : null}
        </div>
        <VisibilityButton deal={deal} />
      </div>
      <People deal={deal} />
      <MoneyGroup deal={deal} />
      <Dates deal={deal} />
      {deal.kind === 'PAID' ? null : <BarterGroup detail={detail} />}
      <Payments detail={detail} />
      <Content detail={detail} />
      <Disputes disputes={detail.disputes} />
      <Emails emails={detail.emails} />
      <Group title="History">
        <ActivityTimeline deal={deal} events={detail.events} />
      </Group>
    </div>
  );
}

/**
 * One deal, read only apart from hiding it (SPEC 12a): the content of the drawer on the Deals tab.
 * It never asks with the deal type, because the API answers 404 to a deal of another type.
 */
export function OwnerDealDetails({ id }: { id: string }) {
  const query = useOwnerDeal(id);
  useOwnerSessionExpiry(query.error);
  if (query.isError) {
    return (
      <LoadError
        title="We could not load this deal"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data) {
    return (
      <div className="owner-section" role="status" aria-busy="true" aria-label="Loading the deal">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  return <OwnerDealView detail={query.data} />;
}
