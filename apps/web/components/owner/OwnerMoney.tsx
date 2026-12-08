'use client';

import { DEAL_KINDS, DEAL_KIND_LABELS } from '@valueskins/shared';
import type { OwnerSummaryMonth, OwnerSummaryResponse } from '@valueskins/shared';
import { formatInr } from '@valueskins/shared';
import { Money } from '@/components/ui/Money';
import { formatCount, formatMonthYear } from '@/lib/format';

/** "Oct 2026" from an India Standard Time `YYYY-MM`. */
export function monthLabel(month: string): string {
  return formatMonthYear(`${month}-15T12:00:00+05:30`);
}

/** Shown in place of a Razorpay figure that could not be loaded, never ₹0.00 (SPEC 12a). */
export const RAZORPAY_UNAVAILABLE = 'Razorpay data could not be loaded';

/** A Razorpay fee or net amount; null means Razorpay data could not be loaded. */
export function RazorpayAmount({ paise }: { paise: number | null }) {
  return paise === null ? (
    <span className="owner-unavailable">{RAZORPAY_UNAVAILABLE}</span>
  ) : (
    <Money paise={paise} />
  );
}

/**
 * A deal's Razorpay fee or net (SPEC 12a): "None" while no fee was paid, and the unavailable line
 * when its Razorpay fee could not be loaded.
 */
export function DealRazorpayAmount({
  paise,
  unavailable,
}: {
  paise: number | null;
  unavailable: boolean;
}) {
  if (unavailable) return <span className="owner-unavailable">{RAZORPAY_UNAVAILABLE}</span>;
  return paise === null ? <span className="c-ink-3">None</span> : <Money paise={paise} />;
}

function Card({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="owner-card">
      <dt className="owner-card-label">{label}</dt>
      <dd className="owner-card-value hm-num">{children}</dd>
      <dd className="hm-small">{hint}</dd>
    </div>
  );
}

/** "Normal deal 3, At a location 1, Products shipped 0": the card's deals by kind. */
function byKind(counts: OwnerSummaryResponse['cards']['dealsByKind']): string {
  return DEAL_KINDS.map((k) => `${DEAL_KIND_LABELS[k]} ${formatCount(counts[k])}`).join(', ');
}

/** The money cards of SPEC 12a. Only what the creators earned is lime (DESIGN.md section 3). */
export function OwnerCards({ cards }: { cards: OwnerSummaryResponse['cards'] }) {
  const cancelled = cards.cancelledAfterFeeCount;
  return (
    <>
      <dl className="owner-cards">
        <Card label="Deals with fee paid" hint={byKind(cards.dealsByKind)}>
          {formatCount(cards.paidDeals)}
        </Card>
        <Card label="Total deal value" hint="The budgets of those deals">
          <Money paise={cards.totalDealValuePaise} />
        </Card>
        <Card label="Creators earned" hint="The creators' share of those budgets">
          <Money paise={cards.creatorsEarnedPaise} creator="total" />
        </Card>
        <Card label="ValueSkins revenue" hint="The fee before GST">
          <Money paise={cards.revenuePaise} />
        </Card>
        <Card label="Razorpay fees" hint="Razorpay's fees on the fee payments, its GST included">
          <RazorpayAmount paise={cards.razorpayFeesPaise} />
        </Card>
        <Card label="Net to ValueSkins" hint="ValueSkins revenue minus Razorpay fees">
          <RazorpayAmount paise={cards.netPaise} />
        </Card>
        <Card label="GST collected" hint="The GST on the fee">
          <Money paise={cards.gstPaise} />
        </Card>
        <Card label="Brands paid ValueSkins" hint="The fee with GST">
          <Money paise={cards.brandsPaidPaise} />
        </Card>
        <Card label="Average deal budget" hint="Total deal value per deal with fee paid">
          <Money paise={cards.averageBudgetPaise} />
        </Card>
        <Card label="Average ValueSkins fee" hint="The fee with GST, per deal with fee paid">
          <Money paise={cards.averageFeePaise} />
        </Card>
      </dl>
      {cancelled > 0 ? (
        <p className="hm-small">
          {cancelled === 1
            ? '1 of these deals was cancelled after the fee was paid. It still counts, because the fee is kept.'
            : `${formatCount(cancelled)} of these deals were cancelled after the fee was paid. They still count, because the fee is kept.`}
        </p>
      ) : null}
    </>
  );
}

/** Month by month, in India Standard Time. The table scrolls inside its own box on a phone. */
export function OwnerMonthTable({ months }: { months: OwnerSummaryMonth[] }) {
  return (
    <div className="owner-table-wrap" role="region" aria-label="Month by month" tabIndex={0}>
      <table className="owner-table">
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Deals with fee paid</th>
            <th scope="col">Total deal value</th>
            <th scope="col">Creators earned</th>
            <th scope="col">Revenue</th>
            <th scope="col">GST</th>
            <th scope="col">Razorpay fees</th>
            <th scope="col">Net</th>
          </tr>
        </thead>
        <tbody>
          {[...months].reverse().map((m) => (
            <tr key={m.month}>
              <th scope="row">{monthLabel(m.month)}</th>
              <td className="hm-num">{formatCount(m.paidDeals)}</td>
              <td>
                <Money paise={m.totalDealValuePaise} />
              </td>
              <td>
                <Money paise={m.creatorsEarnedPaise} creator="total" />
              </td>
              <td>
                <Money paise={m.revenuePaise} />
              </td>
              <td>
                <Money paise={m.gstPaise} />
              </td>
              <td>
                <RazorpayAmount paise={m.razorpayFeesPaise} />
              </td>
              <td>
                <RazorpayAmount paise={m.netPaise} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const BAR = 10;
const GAP = 4;
const HEIGHT = 100;
/** A short range keeps a year's worth of bar slots, so one month is one narrow bar, not a block. */
const MIN_SLOTS = 12;

/**
 * The ValueSkins revenue of each month as ink bars, in plain SVG. Screen readers get the same
 * numbers as text, in the description.
 */
export function OwnerRevenueChart({ months }: { months: OwnerSummaryMonth[] }) {
  const max = Math.max(0, ...months.map((m) => m.revenuePaise));
  const width = Math.max(months.length, MIN_SLOTS) * (BAR + GAP) - GAP;
  const description = months
    .map((m) => `${monthLabel(m.month)}: ${formatInr(m.revenuePaise)}`)
    .join('; ');
  const first = months[0];
  const last = months[months.length - 1];
  return (
    <figure className="owner-chart">
      <svg
        role="img"
        aria-labelledby="owner-chart-title owner-chart-desc"
        viewBox={`0 0 ${width} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="owner-chart-svg"
      >
        <title id="owner-chart-title">ValueSkins revenue by month</title>
        <desc id="owner-chart-desc">{description}</desc>
        {months.map((m, i) => {
          const h =
            max === 0 ? 0 : Math.max((m.revenuePaise / max) * HEIGHT, m.revenuePaise ? 1 : 0);
          return (
            <rect
              key={m.month}
              x={i * (BAR + GAP)}
              y={HEIGHT - h}
              width={BAR}
              height={h}
              className="owner-chart-bar"
            />
          );
        })}
      </svg>
      {first && last ? (
        <figcaption className="owner-chart-axis hm-small" aria-hidden="true">
          {months.length > 1
            ? `${monthLabel(first.month)} to ${monthLabel(last.month)}, oldest on the left`
            : monthLabel(first.month)}
        </figcaption>
      ) : null}
    </figure>
  );
}
