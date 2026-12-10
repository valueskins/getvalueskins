'use client';

import {
  OWNER_FUNNEL_STAGES,
  type OwnerDateRange,
  type OwnerFunnelResponse,
  type OwnerFunnelStageKey,
} from '@valueskins/shared';
import { Bar, BarChart, LabelList, XAxis, YAxis } from 'recharts';
import { LoadError } from '@/components/ui/LoadError';
import { useMediaQuery } from '@/components/ui/useMediaQuery';
import { formatCount } from '@/lib/format';
import { OwnerDealsSection } from './OwnerDealsSection';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { OWNER_PHONE_QUERY, funnelSentence, percentText } from './ownerChart';
import { useOwnerFunnel, useOwnerSummary } from './ownerApi';
import { ChartCard, OWNER_CHART_COLOURS } from './ui/ChartCard';
import { HeadlineCard } from './ui/HeadlineCard';
import { formatDuration } from './ui/format';

const STAGE_LABEL = Object.fromEntries(OWNER_FUNNEL_STAGES.map((s) => [s.key, s.label])) as Record<
  OwnerFunnelStageKey,
  string
>;

const DASH = '-';

/** A stage's count, or 0 when the stage list of this deal type does not have it. */
function stageCount(funnel: OwnerFunnelResponse | undefined, key: OwnerFunnelStageKey) {
  return funnel?.stages.find((s) => s.key === key)?.count ?? 0;
}

const FUNNEL_CARDS = [
  {
    label: 'Published',
    key: 'PUBLISHED',
    info: 'Of the deals created in the range, those that were published. Hidden deals are left out.',
  },
  {
    label: 'Confirmed',
    key: 'CONFIRMED',
    info: 'Of the deals created in the range, those where the brand confirmed a creator.',
  },
  {
    label: 'Completed',
    key: 'COMPLETED',
    info: 'Of the deals created in the range, those that reached Completed.',
  },
] as const;

/**
 * The five numbers of the Deals tab (SPEC 12a). The counts and applications come from the funnel
 * (deals created in the range), compared with the funnel of the period before; the completion rate
 * is the summary's (deals published in the range).
 */
function DealsCards({ range }: { range: OwnerDateRange | null }) {
  const summary = useOwnerSummary(range);
  const funnel = useOwnerFunnel(range);
  const previousRange = summary.data?.previousRange ?? null;
  const before = useOwnerFunnel(previousRange, previousRange !== null);
  useOwnerSessionExpiry(summary.error);
  useOwnerSessionExpiry(funnel.error);
  const previous = previousRange ? before.data : undefined;
  const funnelState = {
    loading: !funnel.data && !funnel.isError,
    error: funnel.isError ? funnel.error : undefined,
    onRetry: () => void funnel.refetch(),
  };
  const current = summary.data?.current;
  const applications = funnel.data?.averages.applicationsPerPublishedDeal ?? null;
  const applicationsBefore = previous?.averages.applicationsPerPublishedDeal;
  return (
    <div className="owner-headlines">
      {FUNNEL_CARDS.map((card) => (
        <HeadlineCard
          key={card.key}
          label={card.label}
          info={card.info}
          {...funnelState}
          value={formatCount(stageCount(funnel.data, card.key))}
          current={funnel.data ? stageCount(funnel.data, card.key) : undefined}
          previous={previous ? stageCount(previous, card.key) : null}
        />
      ))}
      <HeadlineCard
        label="Completion rate"
        info="Of the deals published in the range, the share that reached Completed."
        loading={!summary.data && !summary.isError}
        error={summary.isError ? summary.error : undefined}
        onRetry={() => void summary.refetch()}
        value={
          current?.completionRatePercent == null ? DASH : percentText(current.completionRatePercent)
        }
        current={current?.completionRatePercent ?? undefined}
        previous={summary.data?.previous?.completionRatePercent}
        series={summary.data?.series.points.map((p) => p.completionRatePercent)}
      />
      <HeadlineCard
        label="Applications per published deal"
        info="Applications for each deal published, of the deals created in the range, to one decimal."
        {...funnelState}
        value={applications === null ? DASH : applications.toLocaleString('en-IN')}
        current={applications ?? undefined}
        previous={applicationsBefore}
      />
    </div>
  );
}

/** "3 cancelled: 2 published, no creator confirmed; 1 fee paid, advance not confirmed". */
export function cancelledLine(cancelled: OwnerFunnelResponse['cancelled']): string | null {
  if (cancelled.total === 0) return null;
  const parts = cancelled.byStage
    .filter((s) => s.count > 0)
    .map((s) => `${formatCount(s.count)} ${s.label.charAt(0).toLowerCase()}${s.label.slice(1)}`);
  return `${formatCount(cancelled.total)} cancelled: ${parts.join('; ')}`;
}

interface FunnelBar {
  key: string;
  label: string;
  count: number;
  /** What the bar says at its end: the count and the share of the stage before. */
  text: string;
}

/**
 * "Deal funnel" (SPEC 12a): one horizontal bar for each stage the API returns for the deal type,
 * in its order, never a list of our own. Under it, the time between stages and the cancelled line.
 */
function DealFunnel({ range }: { range: OwnerDateRange | null }) {
  const query = useOwnerFunnel(range);
  // On a phone the stage names get less room, so the bars still have some at 390 pixels.
  const phone = useMediaQuery(OWNER_PHONE_QUERY);
  useOwnerSessionExpiry(query.error);
  const data = query.data;
  if (query.isError) {
    return (
      <LoadError
        title="We could not load the deal funnel"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!data) {
    return (
      <div
        className="owner-chart-card"
        role="status"
        aria-busy="true"
        aria-label="Loading the deal funnel"
      >
        <div className="owner-skeleton-block" />
      </div>
    );
  }
  const bars: FunnelBar[] = data.stages.map((s) => ({
    key: s.key,
    label: s.label,
    count: s.count,
    text:
      s.conversionPercent === null
        ? formatCount(s.count)
        : `${formatCount(s.count)} · ${s.conversionPercent}%`,
  }));
  const empty = (data.stages[0]?.count ?? 0) === 0;
  const cancelled = cancelledLine(data.cancelled);
  const revisions = data.averages.revisionRequestsPerDeal;
  return (
    <section className="owner-funnel" aria-label="Deal funnel and time between stages">
      <ChartCard
        title="Deal funnel"
        info="Deals created in the range, in India Standard Time. A deal counts at every stage it reached, so each bar is the deals that got at least that far; it ends with the count and the share of the stage before. Deleted drafts and hidden deals are left out."
        pointCount={empty ? 0 : bars.length}
        fallbackValue={empty ? 'No deals were created in this range' : undefined}
        height={Math.max(200, bars.length * 40)}
        summary={funnelSentence(data.stages)}
      >
        <BarChart
          data={bars}
          layout="vertical"
          margin={{ top: 4, right: phone ? 64 : 88, left: 0, bottom: 4 }}
        >
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="label"
            width={phone ? 128 : 200}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: phone ? 11 : 13, fill: 'var(--hm-ink-2)' }}
          />
          <Bar
            dataKey="count"
            fill={OWNER_CHART_COLOURS.dealValue}
            fillOpacity={0.8}
            barSize={22}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="text"
              position="right"
              style={{ fontSize: 12, fill: 'var(--hm-ink-2)' }}
            />
          </Bar>
        </BarChart>
      </ChartCard>
      <table className="sr-only">
        <caption>Deal funnel</caption>
        <thead>
          <tr>
            <th scope="col">Stage</th>
            <th scope="col">Deals</th>
            <th scope="col">Of the stage before</th>
          </tr>
        </thead>
        <tbody>
          {data.stages.map((s) => (
            <tr key={s.key}>
              <th scope="row">{s.label}</th>
              <td>{formatCount(s.count)}</td>
              <td>{s.conversionPercent === null ? DASH : `${s.conversionPercent}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {cancelled ? <p className="owner-cancelled-line">{cancelled}</p> : null}
      <div className="owner-small-table-wrap">
        <table className="owner-small-table">
          <caption className="owner-small-caption">Time between stages</caption>
          <thead>
            <tr>
              <th scope="col">From</th>
              <th scope="col">To</th>
              <th scope="col" className="owner-num">
                Median
              </th>
              <th scope="col" className="owner-num">
                Average
              </th>
              <th scope="col" className="owner-num">
                Deals
              </th>
            </tr>
          </thead>
          <tbody>
            {data.averages.daysBetweenStages.map((pair) => (
              <tr key={`${pair.from}-${pair.to}`}>
                <td data-label="From">{STAGE_LABEL[pair.from]}</td>
                <td data-label="To">{STAGE_LABEL[pair.to]}</td>
                <td className="owner-num" data-label="Median">
                  {formatDuration(pair.medianHours)}
                </td>
                <td className="owner-num" data-label="Average">
                  {formatDuration(pair.averageHours)}
                </td>
                <td className="owner-num" data-label="Deals">
                  {formatCount(pair.deals)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="owner-dgroup-note">
          Revision requests per deal that reached content uploaded:{' '}
          {revisions === null ? 'no deals yet' : revisions.toLocaleString('en-IN')}.
        </p>
      </div>
    </section>
  );
}

/**
 * The Deals tab (SPEC 12a): five headline numbers, the deal funnel, then every deal. Each part
 * loads and fails on its own. The deal drawer is opened by the tab (`DealsTab`).
 */
export function OwnerDealsTab({ range }: { range: OwnerDateRange | null }) {
  return (
    <>
      <DealsCards range={range} />
      <DealFunnel range={range} />
      <OwnerDealsSection range={range} />
    </>
  );
}
