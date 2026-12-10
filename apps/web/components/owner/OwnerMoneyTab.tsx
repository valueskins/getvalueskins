'use client';

import {
  OWNER_PROGRESS_GROUPS,
  formatInr,
  type OwnerDateRange,
  type OwnerSettlement,
  type OwnerSummaryMonth,
  type OwnerSummaryResponse,
} from '@valueskins/shared';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import { Badge } from '@/components/ui/Callout';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatCount, formatDate } from '@/lib/format';
import { OwnerDownloadButton } from './OwnerDownloadButton';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { CreatorMoney, RAZORPAY_UNAVAILABLE, RazorpayAmount, monthLabel } from './OwnerMoney';
import { useMediaQuery } from '@/components/ui/useMediaQuery';
import { OWNER_PHONE_QUERY, ownerTimeAxes, seriesLabel, trendSentence } from './ownerChart';
import { owedStageHref, rupeesText } from './ownerNeeds';
import { useOwnerInProgress, useOwnerKind, useOwnerSettlements, useOwnerSummary } from './ownerApi';
import { AllClear } from './ui/AllClear';
import { ChartCard, OWNER_CHART_COLOURS, OWNER_GRID_COLOUR } from './ui/ChartCard';
import { DataTable, type DataColumn } from './ui/DataTable';
import { HeadlineCard } from './ui/HeadlineCard';
import { InfoTip } from './ui/InfoTip';
import { formatMoneyShort } from './ui/format';

const CARD_LABELS = [
  'Net revenue',
  'ValueSkins revenue',
  'Razorpay fees',
  'GST collected',
] as const;

/** The four money cards of the range, each against the period before (SPEC 12a). */
function MoneyCards({ range }: { range: OwnerDateRange | null }) {
  const summary = useOwnerSummary(range);
  useOwnerSessionExpiry(summary.error);
  if (summary.isError) {
    return (
      <>
        {CARD_LABELS.map((label) => (
          <HeadlineCard
            key={label}
            label={label}
            info=""
            error={summary.error}
            onRetry={() => void summary.refetch()}
          />
        ))}
      </>
    );
  }
  if (!summary.data) {
    return (
      <>
        {CARD_LABELS.map((label) => (
          <HeadlineCard key={label} label={label} info="" loading />
        ))}
      </>
    );
  }
  const { current, previous, series } = summary.data;
  const points = series.points;
  return (
    <>
      <HeadlineCard
        label="Net revenue"
        info="ValueSkins revenue (the fee before GST) minus Razorpay's fees, for the deals whose fee was paid in the range."
        value={<RazorpayAmount paise={current.netRevenuePaise} />}
        current={current.netRevenuePaise ?? undefined}
        previous={previous?.netRevenuePaise}
        series={points.map((p) => p.netRevenuePaise)}
      />
      <HeadlineCard
        label="ValueSkins revenue"
        info="The ValueSkins fee before GST, for the deals whose fee was paid in the range."
        value={<Money paise={current.revenuePaise} />}
        current={current.revenuePaise}
        previous={previous?.revenuePaise}
        series={points.map((p) => p.revenuePaise)}
      />
      <HeadlineCard
        label="Razorpay fees"
        info="Razorpay's fees on those fee payments, Razorpay's own GST included."
        value={<RazorpayAmount paise={current.razorpayFeesPaise} />}
        current={current.razorpayFeesPaise ?? undefined}
        previous={previous?.razorpayFeesPaise}
        lowerIsBetter
      />
      <HeadlineCard
        label="GST collected"
        info="The GST on the ValueSkins fee of those deals."
        value={<Money paise={current.gstPaise} />}
        current={current.gstPaise}
        previous={previous?.gstPaise}
        series={points.map((p) => p.gstPaise)}
      />
    </>
  );
}

/** What creators are still owed right now, from money in progress (SPEC 12a). */
function OwedCard() {
  const query = useOwnerInProgress();
  useOwnerSessionExpiry(query.error);
  return (
    <HeadlineCard
      label="Owed to creators"
      info="What brands still owe creators right now, on deals whose fee is paid. The date range does not apply."
      loading={!query.data && !query.isError}
      error={query.isError ? query.error : undefined}
      onRetry={() => void query.refetch()}
      value={query.data ? <CreatorMoney paise={query.data.totalOwedPaise} /> : undefined}
    />
  );
}

export interface RupeePoint {
  key: string;
  label: string;
  longLabel: string;
  creator: number;
  fee: number;
  gst: number;
  /** The deal value of the point: the three parts together, from the API. */
  total: number;
}

export function RupeeTooltip({ active, payload }: Pick<TooltipContentProps, 'active' | 'payload'>) {
  const point = payload?.[0]?.payload as RupeePoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="owner-chart-tooltip">
      <p className="owner-chart-tooltip-date">{point.longLabel}</p>
      <p>
        <span className="owner-swatch money-creator" aria-hidden="true" />
        Creator share {formatInr(point.creator)}
      </p>
      <p>
        <span className="owner-swatch owner-swatch-revenue" aria-hidden="true" />
        ValueSkins fee {formatInr(point.fee)}
      </p>
      <p>
        <span className="owner-swatch owner-swatch-gst" aria-hidden="true" />
        GST {formatInr(point.gst)}
      </p>
      <p className="owner-chart-tooltip-total">Total {formatInr(point.total)}</p>
    </div>
  );
}

/**
 * The bars of "Where each rupee went", one for each point of the series, straight from the API:
 * no amount is worked out here. The total is the point's deal value, which is the three together.
 */
export function rupeePoints(series: OwnerSummaryResponse['series']): RupeePoint[] {
  return series.points.map((p) => ({
    key: p.start,
    label: seriesLabel(p.start, series.bucket, false),
    longLabel: seriesLabel(p.start, series.bucket, true),
    creator: p.creatorsEarnedPaise,
    fee: p.revenuePaise,
    gst: p.gstPaise,
    total: p.totalDealValuePaise,
  }));
}

/**
 * "Where each rupee went" (SPEC 12a): for each point of the series, the creator share, the fee
 * before GST and the GST, stacked. Their total is the point's deal value. Product value is never in it.
 */
function RupeeChart({ range }: { range: OwnerDateRange | null }) {
  const summary = useOwnerSummary(range);
  useOwnerSessionExpiry(summary.error);
  const axes = ownerTimeAxes(useMediaQuery(OWNER_PHONE_QUERY), 56);
  if (summary.isError) {
    return (
      <LoadError
        title="We could not load where each rupee went"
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
        aria-label="Loading Where each rupee went"
      >
        <div className="owner-skeleton-block" />
      </div>
    );
  }
  const chart = rupeePoints(summary.data.series);
  return (
    <>
      <ChartCard
        title="Where each rupee went"
        info="Of the deal value of the deals whose fee was paid: the creator share (on a barter deal, its money, which can be 0), the ValueSkins fee before GST, and the GST on the fee. The retail price of products is never counted."
        pointCount={chart.length}
        fallbackValue={formatInr(summary.data.cards.totalDealValuePaise)}
        summary={`${trendSentence(
          'Deal value',
          summary.data.series.points.map((p) => ({ start: p.start, value: p.totalDealValuePaise })),
          summary.data.series.bucket,
          rupeesText,
        )} Each bar splits it into the creator share, the ValueSkins fee and GST.`}
      >
        <BarChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={OWNER_GRID_COLOUR} vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={{ stroke: OWNER_GRID_COLOUR }}
            {...axes.x}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tickFormatter={(value: number) => formatMoneyShort(value)}
            {...axes.y}
          />
          <Tooltip content={RupeeTooltip} cursor={{ fill: 'var(--hm-bg-2)' }} />
          <Legend verticalAlign="bottom" iconType="square" />
          <Bar
            dataKey="creator"
            name="Creator share"
            stackId="rupee"
            fill={OWNER_CHART_COLOURS.creator}
            isAnimationActive={false}
          />
          <Bar
            dataKey="fee"
            name="ValueSkins fee"
            stackId="rupee"
            fill={OWNER_CHART_COLOURS.valueskins}
            isAnimationActive={false}
          />
          <Bar
            dataKey="gst"
            name="GST"
            stackId="rupee"
            fill={OWNER_CHART_COLOURS.gst}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartCard>
      <table className="sr-only">
        <caption>Where each rupee went, over the range</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Creator share</th>
            <th scope="col">ValueSkins fee</th>
            <th scope="col">GST</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {chart.map((p) => (
            <tr key={p.key}>
              <th scope="row">{p.longLabel}</th>
              <td>{formatInr(p.creator)}</td>
              <td>{formatInr(p.fee)}</td>
              <td>{formatInr(p.gst)}</td>
              <td>{formatInr(p.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

const MONTH_COLUMNS: DataColumn<OwnerSummaryMonth>[] = [
  {
    key: 'month',
    header: 'Month',
    render: (m) => monthLabel(m.month),
    sortValue: (m) => m.month,
  },
  {
    key: 'deals',
    header: 'Deals with fee paid',
    numeric: true,
    render: (m) => formatCount(m.paidDeals),
    sortValue: (m) => m.paidDeals,
  },
  {
    key: 'value',
    header: 'Deal value',
    numeric: true,
    render: (m) => <Money paise={m.totalDealValuePaise} />,
    sortValue: (m) => m.totalDealValuePaise,
  },
  {
    key: 'creators',
    header: 'Creators earned',
    numeric: true,
    render: (m) => <CreatorMoney paise={m.creatorsEarnedPaise} />,
    sortValue: (m) => m.creatorsEarnedPaise,
  },
  {
    key: 'revenue',
    header: 'Revenue',
    numeric: true,
    render: (m) => <Money paise={m.revenuePaise} />,
    sortValue: (m) => m.revenuePaise,
  },
  {
    key: 'gst',
    header: 'GST',
    numeric: true,
    render: (m) => <Money paise={m.gstPaise} />,
    sortValue: (m) => m.gstPaise,
  },
  {
    key: 'net',
    header: 'Net',
    numeric: true,
    render: (m) =>
      m.netPaise === null ? (
        <span className="owner-unavailable">{RAZORPAY_UNAVAILABLE}</span>
      ) : (
        <div className="owner-cell-lines">
          <Money paise={m.netPaise} />
          <span className="c-ink-3 t-small">
            Fees {m.razorpayFeesPaise === null ? 'not loaded' : formatInr(m.razorpayFeesPaise)}
          </span>
        </div>
      ),
    sortValue: (m) => m.netPaise ?? Number.NEGATIVE_INFINITY,
  },
];

/** Month by month, newest first, with its CSV (SPEC 12a). Razorpay fees sit under the net. */
function MonthByMonth({ range }: { range: OwnerDateRange | null }) {
  const summary = useOwnerSummary(range);
  useOwnerSessionExpiry(summary.error);
  return (
    <section className="owner-section" aria-labelledby="owner-months-heading">
      <div className="owner-section-head owner-section-row">
        <h2 id="owner-months-heading" className="hm-h3 owner-heading-tip">
          Month by month
          <InfoTip label="Month by month">
            By the date the ValueSkins fee was paid, in India Standard Time. Net is the revenue
            minus Razorpay&apos;s fees, which are under it.
          </InfoTip>
        </h2>
        <OwnerDownloadButton section="months" label="month by month" range={range} />
      </div>
      {summary.isError ? (
        <LoadError
          title="We could not load the months"
          error={summary.error}
          onRetry={() => void summary.refetch()}
        />
      ) : !summary.data ? (
        <div className="owner-panel" role="status" aria-busy="true" aria-label="Loading the months">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="mt-3 h-5 w-1/2" />
        </div>
      ) : (
        <DataTable
          caption="Month by month"
          columns={MONTH_COLUMNS}
          rows={summary.data.months}
          rowKey={(m) => m.month}
          emptyText="No fees paid in this range yet"
          initialSort={{ key: 'month', direction: 'desc' }}
        />
      )}
    </section>
  );
}

/** Razorpay's settlement statuses in words; anything else is shown as Razorpay sent it. */
const SETTLEMENT_STATUS: Record<string, { kind: 'ok' | 'wait' | 'error'; text: string }> = {
  processed: { kind: 'ok', text: 'Processed' },
  created: { kind: 'wait', text: 'Created' },
  failed: { kind: 'error', text: 'Failed' },
};

const SETTLEMENT_COLUMNS: DataColumn<OwnerSettlement>[] = [
  {
    key: 'date',
    header: 'Date',
    render: (s) => formatDate(s.createdAt),
    sortValue: (s) => s.createdAt,
  },
  {
    key: 'amount',
    header: 'Amount',
    numeric: true,
    render: (s) => <Money paise={s.amountPaise} />,
    sortValue: (s) => s.amountPaise,
  },
  {
    key: 'fees',
    header: 'Fees',
    numeric: true,
    render: (s) => (
      <div className="owner-cell-lines">
        <Money paise={s.feesPaise} />
        <span className="c-ink-3 t-small">GST {formatInr(s.taxPaise)}</span>
      </div>
    ),
    sortValue: (s) => s.feesPaise,
  },
  {
    key: 'status',
    header: 'Status',
    render: (s) => {
      const known = SETTLEMENT_STATUS[s.status];
      return <Badge kind={known?.kind ?? 'wait'}>{known?.text ?? s.status}</Badge>;
    },
  },
  {
    key: 'utr',
    header: 'Bank reference',
    render: (s) =>
      s.utr ? <span className="t-mono">{s.utr}</span> : <span className="c-ink-3">None yet</span>,
  },
];

/**
 * The latest 10 Razorpay settlements to the bank account (SPEC 12a). A settlement covers many
 * payments, so the range, the deal type and hidden deals do not apply to it.
 */
function Settlements() {
  const query = useOwnerSettlements();
  useOwnerSessionExpiry(query.error);
  const list = query.data?.settlements;
  return (
    <section className="owner-section" aria-labelledby="owner-settlements-heading">
      <div className="owner-section-head">
        <h2 id="owner-settlements-heading" className="hm-h3 owner-heading-tip">
          Settlements
          <InfoTip label="Settlements">
            All deal types. The latest 10 transfers from Razorpay to the bank account; the date
            range and hidden deals do not apply.
          </InfoTip>
        </h2>
      </div>
      {query.isError ? (
        <LoadError
          title="We could not load the settlements"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : !query.data ? (
        <div
          className="owner-panel"
          role="status"
          aria-busy="true"
          aria-label="Loading the settlements"
        >
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="mt-3 h-5 w-1/2" />
        </div>
      ) : list === null ? (
        <p className="owner-panel owner-empty">{RAZORPAY_UNAVAILABLE}</p>
      ) : (
        <DataTable
          caption="Settlements"
          columns={SETTLEMENT_COLUMNS}
          rows={list ?? []}
          rowKey={(s) => s.id}
          emptyText="No settlements yet"
        />
      )}
    </section>
  );
}

const STAGE_LABEL = Object.fromEntries(OWNER_PROGRESS_GROUPS.map((g) => [g.key, g.label]));

/**
 * "Owed to creators" (SPEC 12a): one compact row for each stage that has deals in it, right now,
 * each opening the deals of that stage. A barter deal is never in an advance stage.
 */
function OwedToCreators() {
  const kind = useOwnerKind();
  const query = useOwnerInProgress();
  useOwnerSessionExpiry(query.error);
  const groups = query.data?.groups.filter((g) => g.count > 0) ?? [];
  return (
    <section className="owner-section" aria-labelledby="owner-owed-heading">
      <div className="owner-section-head">
        <h2 id="owner-owed-heading" className="hm-h3 owner-heading-tip">
          Owed to creators
          <InfoTip label="Owed to creators">
            Right now, so the date range does not apply. What brands still owe creators on deals
            whose fee is paid, by stage. Brands pay creators directly by UPI.
          </InfoTip>
        </h2>
      </div>
      {query.isError ? (
        <LoadError
          title="We could not load what creators are owed"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : !query.data ? (
        <div
          className="owner-panel"
          role="status"
          aria-busy="true"
          aria-label="Loading what creators are owed"
        >
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="mt-3 h-5 w-1/2" />
        </div>
      ) : groups.length === 0 ? (
        <AllClear>All clear. Nothing is owed to creators right now.</AllClear>
      ) : (
        <ul className="owner-owed-list">
          {groups.map((g) => {
            const label = STAGE_LABEL[g.key] ?? g.key;
            const deals = g.count === 1 ? '1 deal' : `${formatCount(g.count)} deals`;
            return (
              <li key={g.key}>
                <Link
                  href={owedStageHref(g, kind)}
                  className="owner-owed-row"
                  aria-label={`${label}: ${deals}, ${formatInr(g.owedPaise)}`}
                >
                  <span className="owner-owed-stage">{label}</span>
                  <span className="owner-owed-count">{deals}</span>
                  <span className="owner-owed-amount">
                    <CreatorMoney paise={g.owedPaise} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * The Money tab (SPEC 12a): five headline cards, where each rupee went, month by month,
 * settlements and what creators are owed. Each part loads and fails on its own.
 */
export function OwnerMoneyTab({ range }: { range: OwnerDateRange | null }) {
  return (
    <>
      <div className="owner-headlines">
        <MoneyCards range={range} />
        <OwedCard />
      </div>
      <RupeeChart range={range} />
      <MonthByMonth range={range} />
      <div className="owner-overview-row">
        <Settlements />
        <OwedToCreators />
      </div>
    </>
  );
}
