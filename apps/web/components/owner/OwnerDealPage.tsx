'use client';

import {
  BARTER_DEAL_LABEL,
  DEAL_KIND_LABELS,
  type AdminEmail,
  type DisputeView,
  type OwnerDealDetailResponse,
} from '@valueskins/shared';
import { DisputeBadge, FeeSection, roleWord } from '@/components/admin/AdminDealPage';
import { MaskedAddressSection } from '@/components/deal/MaskedAddressSection';
import { PaymentRecord } from '@/components/deal/PaymentRecord';
import { Section } from '@/components/deal/Section';
import { ActivitySection } from '@/components/deal/Sections';
import { StatusBadge } from '@/components/deal/StatusBadge';
import { Badge } from '@/components/ui/Callout';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatFullDayTime } from '@/lib/dealFormat';
import { at } from '@/lib/dealView';
import { formatCount } from '@/lib/format';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { DealRazorpayAmount } from './OwnerMoney';
import { useOwnerDeal } from './ownerApi';

type Detail = OwnerDealDetailResponse;

const INVOICE_LABEL = {
  COMMISSION_TAX_INVOICE: 'Tax invoice for the fee',
  ADVANCE_PAYMENT_RECORD: 'Advance payment record',
  FINAL_PAYMENT_RECORD: 'Final payment record',
} as const;

function when(value: string | null) {
  return value ? formatFullDayTime(value) : 'Not yet';
}

function amount(paise: number | null, creator?: 'total' | 'advance' | 'final') {
  return paise === null ? 'Not set' : <Money paise={paise} creator={creator} />;
}

/** Everything the deal table row shows, as a list (SPEC 12a). A barter deal has no advance. */
function DealFacts({ deal }: { deal: Detail['deal'] }) {
  const barter = deal.kind !== 'PAID';
  return (
    <Section title="Deal" fold="never">
      <dl className="kv px-6 py-4">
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
        <dt>Deal type</dt>
        <dd>
          {barter
            ? `${BARTER_DEAL_LABEL}, ${DEAL_KIND_LABELS[deal.kind]}`
            : DEAL_KIND_LABELS[deal.kind]}
        </dd>
        <dt>Applications</dt>
        <dd>{formatCount(deal.applicationCount)}</dd>
        <dt>Budget</dt>
        <dd>{amount(deal.budgetPaise)}</dd>
        {barter ? (
          <>
            <dt>Money for the creator</dt>
            <dd>
              {deal.creatorAmountPaise === 0 ? 'None' : amount(deal.creatorAmountPaise, 'total')}
            </dd>
          </>
        ) : (
          <>
            <dt>Creator amount</dt>
            <dd>{amount(deal.creatorAmountPaise, 'total')}</dd>
            <dt>Advance</dt>
            <dd>{amount(deal.advancePaise, 'advance')}</dd>
            <dt>Final</dt>
            <dd>{amount(deal.finalPaise, 'final')}</dd>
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
        <dt>Created</dt>
        <dd>{when(deal.createdAt)}</dd>
        <dt>Published</dt>
        <dd>{when(deal.publishedAt)}</dd>
        <dt>Confirmed</dt>
        <dd>{when(deal.confirmedAt)}</dd>
        <dt>Fee paid</dt>
        <dd>{when(deal.commissionPaidAt)}</dd>
        {barter ? null : (
          <>
            <dt>Advance confirmed</dt>
            <dd>{when(deal.advancePaidAt)}</dd>
          </>
        )}
        <dt>Completed</dt>
        <dd>{when(deal.completedAt)}</dd>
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
      </dl>
    </Section>
  );
}

function UpiSection({ detail }: { detail: Detail }) {
  return (
    <Section
      fold="never"
      title="UPI records"
      aside="Every record"
      footer="Paid directly by the brand to the creator by UPI. ValueSkins did not receive or hold this money."
    >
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
        <p className="sec-empty">No UPI payments recorded yet.</p>
      )}
    </Section>
  );
}

function ContentSection({ detail }: { detail: Detail }) {
  const links = detail.contentUploads;
  return (
    <Section
      title="Content links"
      fold="never"
      aside={links.length ? `${links.length} shared` : undefined}
    >
      {links.length ? (
        links.map((l, i) => (
          <div key={`${l.link}-${i}`} className="rec">
            <p className="rec-k">Link {i + 1}</p>
            <div className="min-w-0">
              <a
                href={l.link}
                target="_blank"
                rel="noreferrer"
                className="owner-content-link t-mono t-small block truncate"
              >
                {l.link}
              </a>
              <p className="rec-sub">Shared {formatFullDayTime(l.uploadedAt)}</p>
            </div>
            {l.link === detail.contentLink ? <Badge kind="progress">Latest</Badge> : <span />}
          </div>
        ))
      ) : (
        <p className="sec-empty">No content shared.</p>
      )}
    </Section>
  );
}

function DisputesSection({ disputes }: { disputes: DisputeView[] }) {
  return (
    <Section
      fold="never"
      title="Disputes"
      aside={disputes.length ? `${disputes.length} on this deal` : undefined}
    >
      {disputes.length ? (
        disputes.map((d) => (
          <div
            key={d.id}
            className="flex flex-col gap-2.5 border-t border-border px-6 py-4 first:border-t-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="t-body font-semibold">{d.subject}</p>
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
        <p className="sec-empty">No disputes on this deal.</p>
      )}
    </Section>
  );
}

const EMAIL_STATUS = {
  SENT: ['ok', 'Sent'],
  QUEUED: ['wait', 'Queued'],
  FAILED: ['error', 'Failed'],
} as const;

function EmailsSection({ emails }: { emails: AdminEmail[] }) {
  return (
    <Section title="Emails" fold="never" aside={emails.length ? 'Newest first' : undefined}>
      {emails.length ? (
        emails.map((e) => {
          const [kind, text] = EMAIL_STATUS[e.status as keyof typeof EMAIL_STATUS] ?? [
            'wait',
            e.status,
          ];
          return (
            <details
              key={e.id}
              className="owner-email border-t border-border px-6 py-4 first:border-t-0"
            >
              <summary className="flex flex-wrap items-center justify-between gap-3">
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
        <p className="sec-empty">No emails sent for this deal.</p>
      )}
    </Section>
  );
}

function OwnerDealView({ detail }: { detail: Detail }) {
  const { deal } = detail;
  return (
    <>
      <div className="owner-section-head">
        <p className="t-mono hm-small">{deal.shortId}</p>
        <h3 className="hm-h3">{deal.title ?? 'Untitled draft'}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={deal.status} />
          {deal.hidden ? <span className="hm-small">Hidden from totals</span> : null}
        </div>
      </div>
      <div className="owner-deal">
        <DealFacts deal={deal} />
        <FeeSection payments={detail.payments} fold="never" />
        <UpiSection detail={detail} />
        <MaskedAddressSection address={detail.shippingAddress} fold="never" />
        <ContentSection detail={detail} />
        <DisputesSection disputes={detail.disputes} />
        <EmailsSection emails={detail.emails} />
        <ActivitySection deal={deal} events={detail.events} fold="never" />
      </div>
    </>
  );
}

/** One deal, read only (SPEC 12a): the content of the drawer on the Deals tab. */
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
