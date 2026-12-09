'use client';

import {
  DEAL_KINDS,
  formatInr,
  type OwnerDateRange,
  type OwnerKindFilter,
  type OwnerSummaryResponse,
} from '@valueskins/shared';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { RAZORPAY_UNAVAILABLE, monthLabel } from './OwnerMoney';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { OwnerLatestDeals } from './OwnerLatestDeals';
import { OwnerNeedsYou } from './OwnerNeedsYou';
import { useOwnerKind, useOwnerSummary } from './ownerApi';
import { OWNER_KIND_SHORT } from './ownerRange';
import { ChartCard, OWNER_CHART_COLOURS, OWNER_GRID_COLOUR } from './ui/ChartCard';
import { HeadlineCard } from './ui/HeadlineCard';
import { formatMoneyShort } from './ui/format';

/** "42.5%": a rate the API gives in percent, to one decimal. */
export const percentText = (rate: number): string => `${rate.toFixed(1)}%`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "9 Oct" from an India Standard Time `YYYY-MM-DD`; a month bucket `YYYY-MM` is "Oct 2026". */
function pointLabel(start: string, bucket: 'day' | 'week' | 'month', long: boolean): string {
  if (bucket === 'month') return monthLabel(start);
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  const text = `${d} ${MONTHS[m - 1]}${long ? ` ${y}` : ''}`;
  return bucket === 'week' && long ? `Week of ${text}` : text;
}

const DASH = '-';

/** The deals by type, small, under the deal count: "2 normal · 1 at a location · 0 products shipped". */
export function byKindLine(counts: OwnerSummaryResponse['current']['dealsByKind']): string {
  return DEAL_KINDS.map((k) => `${counts[k]} ${OWNER_KIND_SHORT[k].toLowerCase()}`).join(' · ');
}

/** What the take rate card shows for the filter in use (SPEC 12a). */
export function takeRateView(
  current: OwnerSummaryResponse['current'],
  previous: OwnerSummaryResponse['current'] | null,
  kind: OwnerKindFilter,
) {
  const barter = kind === 'BARTER_LOCATION' || kind === 'BARTER_PRODUCTS';
  const value = barter ? current.takeRateAllPercent : current.takeRatePercent;
  const before = barter ? previous?.takeRateAllPercent : previous?.takeRatePercent;
  const allText =
    !barter && current.takeRateAllPercent !== null
      ? `All deals ${percentText(current.takeRateAllPercent)}`
      : null;
  let sub: string | null = allText;
  if (value === null) {
    const none = barter ? 'No deals in this range' : 'No normal deals in this range';
    sub = allText ? `${none} · ${allText}` : none;
  }
  return { value, before, sub };
}

function OverviewCards({ range }: { range: OwnerDateRange | null }) {
  const kind = useOwnerKind();
  const summary = useOwnerSummary(range);
  useOwnerSessionExpiry(summary.error);
  const data = summary.data;

  if (summary.isError) {
    return (
      <LoadError
        title="We could not load the headline numbers"
        error={summary.error}
        onRetry={() => void summary.refetch()}
      />
    );
  }
  if (!data) {
    return (
      <div className="owner-headlines">
        {[
          'Net revenue',
          'Total deal value',
          'Deals with fee paid',
          'Take rate',
          'Completion rate',
        ].map((label) => (
          <HeadlineCard key={label} label={label} info="" loading />
        ))}
      </div>
    );
  }
  const { current, previous, series } = data;
  const points = series.points;
  const take = takeRateView(current, previous, kind);
  return (
    <div className="owner-headlines">
      <HeadlineCard
        label="Net revenue"
        info="ValueSkins revenue (the fee before GST) minus Razorpay's fees, for the deals whose fee was paid in the range."
        value={
          current.netRevenuePaise === null ? (
            <span className="owner-unavailable">{RAZORPAY_UNAVAILABLE}</span>
          ) : (
            <Money paise={current.netRevenuePaise} />
          )
        }
        current={current.netRevenuePaise ?? undefined}
        previous={previous?.netRevenuePaise}
        series={points.map((p) => p.netRevenuePaise)}
      />
      <HeadlineCard
        label="Total deal value"
        info="The budgets of the deals whose ValueSkins fee was paid in the range. A budget is the creator's money plus the ValueSkins fee."
        value={<Money paise={current.totalDealValuePaise} />}
        current={current.totalDealValuePaise}
        previous={previous?.totalDealValuePaise}
        series={points.map((p) => p.totalDealValuePaise)}
      />
      <HeadlineCard
        label="Deals with fee paid"
        info="Deals whose ValueSkins fee was paid in the range, of the deal type chosen at the top. Hidden deals are left out."
        value={current.paidDeals}
        sub={kind === 'ALL' ? byKindLine(current.dealsByKind) : undefined}
        current={current.paidDeals}
        previous={previous?.paidDeals}
        series={points.map((p) => p.paidDeals)}
      />
      <HeadlineCard
        label="Take rate"
        info={
          kind === 'BARTER_LOCATION' || kind === 'BARTER_PRODUCTS'
            ? 'ValueSkins revenue over total deal value, for this deal type. A barter deal is mostly the fee, so this is high.'
            : 'ValueSkins revenue over total deal value, for normal deals only. With every deal type, the rate over all deals is under it.'
        }
        value={take.value === null ? DASH : percentText(take.value)}
        sub={take.sub}
        current={take.value ?? undefined}
        previous={take.before}
        series={points.map((p) =>
          kind === 'BARTER_LOCATION' || kind === 'BARTER_PRODUCTS'
            ? p.takeRateAllPercent
            : p.takeRatePercent,
        )}
      />
      <HeadlineCard
        label="Completion rate"
        info="Of the deals published in the range, the share that reached Completed."
        value={
          current.completionRatePercent === null ? DASH : percentText(current.completionRatePercent)
        }
        current={current.completionRatePercent ?? undefined}
        previous={previous?.completionRatePercent}
        series={points.map((p) => p.completionRatePercent)}
      />
    </div>
  );
}

interface ChartPoint {
  key: string;
  label: string;
  longLabel: string;
  dealValue: number;
  revenue: number;
}

function ChartTooltip({ active, payload }: Pick<TooltipContentProps, 'active' | 'payload'>) {
  const point = payload?.[0]?.payload as ChartPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="owner-chart-tooltip">
      <p className="owner-chart-tooltip-date">{point.longLabel}</p>
      <p>
        <span className="owner-swatch owner-swatch-value" aria-hidden="true" />
        Total deal value {formatInr(point.dealValue)}
      </p>
      <p>
        <span className="owner-swatch owner-swatch-revenue" aria-hidden="true" />
        ValueSkins revenue {formatInr(point.revenue)}
      </p>
    </div>
  );
}

/** Revenue and deal value over the range: an area chart, or the number when there is too little history. */
function OverviewChart({ range }: { range: OwnerDateRange | null }) {
  const summary = useOwnerSummary(range);
  useOwnerSessionExpiry(summary.error);
  const data = summary.data;
  if (summary.isError) {
    return (
      <LoadError
        title="We could not load the revenue chart"
        error={summary.error}
        onRetry={() => void summary.refetch()}
      />
    );
  }
  if (!data) {
    return (
      <div
        className="owner-chart-card"
        role="status"
        aria-busy="true"
        aria-label="Loading Revenue and deal value"
      >
        <div className="owner-skeleton-block" />
      </div>
    );
  }
  const { bucket, points } = data.series;
  const chart: ChartPoint[] = points.map((p) => ({
    key: p.start,
    label: pointLabel(p.start, bucket, false),
    longLabel: pointLabel(p.start, bucket, true),
    dealValue: p.totalDealValuePaise,
    revenue: p.revenuePaise,
  }));
  return (
    <>
      <ChartCard
        title="Revenue and deal value"
        info="ValueSkins revenue (the fee before GST) in the accent colour, over the total deal value of the same deals. By the date the fee was paid."
        pointCount={chart.length}
        fallbackValue={formatInr(data.cards.revenuePaise)}
      >
        <AreaChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={OWNER_GRID_COLOUR} vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={{ stroke: OWNER_GRID_COLOUR }}
            tick={{ fontSize: 12, fill: 'var(--hm-ink-3)' }}
            minTickGap={24}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            tickFormatter={(value: number) => formatMoneyShort(value)}
            tick={{ fontSize: 12, fill: 'var(--hm-ink-3)' }}
          />
          <Tooltip content={ChartTooltip} />
          <Legend verticalAlign="bottom" iconType="square" />
          <Area
            type="monotone"
            dataKey="dealValue"
            name="Total deal value"
            stroke={OWNER_CHART_COLOURS.dealValue}
            fill={OWNER_CHART_COLOURS.dealValue}
            fillOpacity={0.12}
            strokeWidth={2}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="revenue"
            name="ValueSkins revenue"
            stroke={OWNER_CHART_COLOURS.valueskins}
            fill={OWNER_CHART_COLOURS.valueskins}
            fillOpacity={0.4}
            strokeWidth={2}
            isAnimationActive={false}
          />
        </AreaChart>
      </ChartCard>
      <table className="sr-only">
        <caption>Revenue and deal value over the range</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Total deal value</th>
            <th scope="col">ValueSkins revenue</th>
          </tr>
        </thead>
        <tbody>
          {chart.map((p) => (
            <tr key={p.key}>
              <th scope="row">{p.longLabel}</th>
              <td>{formatInr(p.dealValue)}</td>
              <td>{formatInr(p.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/**
 * The Overview tab (SPEC 12a): five headline numbers, the revenue chart beside what needs the
 * owner, and the latest deals. Each part loads and fails on its own.
 */
export function OwnerOverview({ range }: { range: OwnerDateRange | null }) {
  return (
    <>
      <OverviewCards range={range} />
      <div className="owner-overview-row">
        <OverviewChart range={range} />
        <OwnerNeedsYou />
      </div>
      <OwnerLatestDeals range={range} />
    </>
  );
}
