import {
  BARTER_DEAL_LABEL,
  DEAL_KIND_LABELS,
  PRODUCT_DISPOSITION_LABELS,
  type DealKind,
  type ProductDisposition,
} from '@valueskins/shared';
import { Badge } from '@/components/ui/Callout';
import { Money } from '@/components/ui/Money';

export const NO_MONEY_TEXT = 'No money, barter';

/** What the API says about a barter deal; the same fields on a list item, a deal and the form. */
export interface BarterTermsDeal {
  kind?: DealKind;
  creatorAmountPaise: number | null;
  products?: Array<{ name: string; quantity: number }>;
  productValuePaise?: number | null;
  productDisposition?: ProductDisposition | null;
  courierPartner?: string | null;
  shipWithinDays?: number | null;
  contentDueDays?: number | null;
}

export function dayCount(days: number): string {
  return days === 1 ? '1 day' : `${days} days`;
}

/** "Content due 14 days after you receive the products", in the reader's own words. */
export function contentDueText(days: number, reader: 'creator' | 'brand'): string {
  const who = reader === 'creator' ? 'you receive' : 'the creator receives';
  return `Content due ${dayCount(days)} after ${who} the products`;
}

export function BarterBadge({ kind, short }: { kind?: DealKind; short?: boolean }) {
  if (!kind || kind === 'PAID') return null;
  return <Badge kind="draft">{short ? 'Barter' : `Barter: ${DEAL_KIND_LABELS[kind]}`}</Badge>;
}

function Term({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="t-small c-ink-2">{label}</dt>
      <dd className="t-small m-0 min-w-0 break-words text-right">{children}</dd>
    </div>
  );
}

/**
 * The terms of a barter deal (docs/BARTER_PLAN.md section 2). The retail price is information, so
 * it is plain ink; only the money for the creator gets the lime fill. `full` adds how the products
 * are sent, for the deal page.
 */
export function BarterTerms({
  deal,
  reader,
  full,
}: {
  deal: BarterTermsDeal;
  reader: 'creator' | 'brand';
  full?: boolean;
}) {
  const products = deal.products ?? [];
  const shipped = deal.kind === 'BARTER_PRODUCTS';
  const money = deal.creatorAmountPaise ?? 0;
  return (
    <div className="flex flex-col gap-1.5">
      <dl className="m-0 flex flex-col gap-1.5" aria-label={`${BARTER_DEAL_LABEL} terms`}>
        {shipped && products.length > 0 ? (
          <Term label="Products">
            {products.map((p, i) => (
              <span key={i} className="block">
                {p.name} x {p.quantity}
              </span>
            ))}
          </Term>
        ) : null}
        {shipped && deal.productValuePaise != null ? (
          <Term label="Total retail price">
            <Money paise={deal.productValuePaise} size="s" />
          </Term>
        ) : null}
        {shipped && deal.productDisposition ? (
          <Term label="Keep or return">{PRODUCT_DISPOSITION_LABELS[deal.productDisposition]}</Term>
        ) : null}
        {full && shipped && deal.courierPartner ? (
          <Term label="Courier partner">{deal.courierPartner}</Term>
        ) : null}
        {full && shipped && deal.shipWithinDays != null ? (
          <Term label="Ship within">{dayCount(deal.shipWithinDays)}</Term>
        ) : null}
        {money > 0 ? (
          <Term label={reader === 'creator' ? 'You receive' : 'Money for the creator'}>
            <Money paise={money} size="m" creator="total" />
          </Term>
        ) : (
          <Term label="Money">{NO_MONEY_TEXT}</Term>
        )}
      </dl>
      {shipped && deal.contentDueDays != null ? (
        <p className="t-small c-ink-2">{contentDueText(deal.contentDueDays, reader)}</p>
      ) : null}
    </div>
  );
}
