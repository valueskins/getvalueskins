'use client';

import type { OwnerBreakdownItem, OwnerUsersSummaryResponse } from '@valueskins/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useId } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Pager, useCursorPages } from '@/components/admin/Pager';
import { StatusBadge } from '@/components/deal/StatusBadge';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatCount } from '@/lib/format';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { useOwnerDeals, useOwnerKind } from './ownerApi';
import { deletedLine, signupPoints } from './ownerPeople';
import { OWNER_KIND_SHORT, ownerDealHref } from './ownerRange';
import { useMediaQuery } from '@/components/ui/useMediaQuery';
import { OWNER_PHONE_QUERY, breakdownSentence, ownerTimeAxes, trendSentence } from './ownerChart';
import { ChartCard, OWNER_CHART_COLOURS, OWNER_GRID_COLOUR } from './ui/ChartCard';
import { InfoTip } from './ui/InfoTip';

const DEBOUNCE_MS = 300;

/** Runs `apply` a moment after `text` stops changing, when it differs from the URL's value. */
export function useDebouncedChange(text: string, current: string, apply: (value: string) => void) {
  useEffect(() => {
    if (text === current) return;
    const timer = setTimeout(() => apply(text), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);
}

/**
 * Puts the URL's value back in the box when the URL changes some other way (the back button). A
 * box whose cleaned text already matches is left alone, so typing is not cut.
 */
export function useSyncedBox(
  box: string,
  urlValue: string,
  clean: (value: string) => string,
  set: (value: string) => void,
) {
  useEffect(() => {
    if (clean(box) !== urlValue) set(urlValue);
  }, [urlValue]);
}

/** The one small grey line of deleted accounts under a people table; nothing when there are none. */
export function DeletedLine({ count }: { count: number }) {
  const text = deletedLine(count);
  return text ? <p className="owner-deleted-line">{text}</p> : null;
}

/** "Sign-ups" (SPEC 12a): new creators or new brands at each point of the series, as bars. */
export function SignupsChart({
  series,
  which,
  total,
}: {
  series: OwnerUsersSummaryResponse['series'];
  which: 'creators' | 'brands';
  total: number;
}) {
  const points = signupPoints(series, which);
  const noun = which === 'creators' ? 'creators' : 'brands';
  const axes = ownerTimeAxes(useMediaQuery(OWNER_PHONE_QUERY), 40);
  const summary = `${trendSentence(
    `New ${noun}`,
    series.points.map((p) => ({ start: p.start, value: p[which] })),
    series.bucket,
    formatCount,
  )} ${formatCount(total)} in the range.`;
  return (
    <>
      <ChartCard
        title="Sign-ups"
        info={`New ${noun} at each point of the range, by the date they signed up, in India Standard Time. Deleted accounts are not counted. All deal types.`}
        pointCount={points.length}
        fallbackValue={formatCount(total)}
        summary={summary}
      >
        <BarChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={OWNER_GRID_COLOUR} vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={{ stroke: OWNER_GRID_COLOUR }}
            {...axes.x}
          />
          <YAxis tickLine={false} axisLine={false} allowDecimals={false} {...axes.y} />
          <Tooltip
            cursor={{ fill: 'var(--hm-bg-2)' }}
            labelFormatter={(_, payload) =>
              (payload?.[0]?.payload as { longLabel?: string } | undefined)?.longLabel ?? ''
            }
            formatter={(value) => [formatCount(Number(value)), `New ${noun}`]}
          />
          <Bar
            dataKey="count"
            name={`New ${noun}`}
            fill={OWNER_CHART_COLOURS.dealValue}
            fillOpacity={0.8}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartCard>
      <table className="sr-only">
        <caption>Sign-ups over the range</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">New {noun}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.key}>
              <th scope="row">{p.longLabel}</th>
              <td>{formatCount(p.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/**
 * A small horizontal bar chart of one breakdown of creators, with its count on each bar, and one
 * sentence for screen readers on its biggest line.
 */
export function BreakdownChart({
  title,
  info,
  items,
}: {
  title: string;
  info: string;
  items: OwnerBreakdownItem[];
}) {
  const shown = items.filter((i) => i.count > 0);
  const summaryId = useId();
  return (
    <section className="owner-breakdown-card" aria-label={title} aria-describedby={summaryId}>
      <h3 className="owner-chart-title">
        {title}
        <InfoTip label={title}>{info}</InfoTip>
      </h3>
      <p id={summaryId} className="sr-only">
        {breakdownSentence('creators', shown)}
      </p>
      {shown.length === 0 ? (
        <p className="owner-breakdown-empty">Nobody yet</p>
      ) : (
        <div className="owner-breakdown-body" style={{ height: shown.length * 28 + 8 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={shown}
              layout="vertical"
              margin={{ top: 4, right: 40, left: 0, bottom: 4 }}
            >
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis
                type="category"
                dataKey="label"
                width={96}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: 'var(--hm-ink-2)' }}
              />
              <Bar
                dataKey="count"
                fill={OWNER_CHART_COLOURS.dealValue}
                fillOpacity={0.8}
                barSize={16}
                isAnimationActive={false}
              >
                <LabelList
                  dataKey="count"
                  position="right"
                  formatter={(value: unknown) => formatCount(Number(value))}
                  style={{ fontSize: 12, fill: 'var(--hm-ink-2)' }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{title}</th>
            <th scope="col">People</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((i) => (
            <tr key={i.label}>
              <th scope="row">{i.label}</th>
              <td>{formatCount(i.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/**
 * One creator's or one brand's deals in their drawer (SPEC 12a): every date, the deal type of the
 * top bar, hidden deals left out, 25 a page. Each opens the deal drawer.
 */
export function PersonDeals({ who }: { who: { creatorId: string } | { brandId: string } }) {
  const params = useSearchParams();
  const pages = useCursorPages();
  const list = useOwnerDeals(
    { range: null, kind: useOwnerKind(), status: '', q: '', showHidden: false, ...who },
    pages.cursor,
  );
  useOwnerSessionExpiry(list.error);
  const data = list.data;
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
      <div role="status" aria-busy="true" aria-label="Loading the deals">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="mt-3 h-5 w-1/2" />
      </div>
    );
  }
  if (data.items.length === 0) return <p className="owner-dgroup-empty">No deals yet.</p>;
  return (
    <>
      <ul className="owner-person-deals">
        {data.items.map((d) => (
          <li key={d.id}>
            <Link href={ownerDealHref(d.id, params)} className="owner-person-deal">
              <span className="owner-cell-lines min-w-0">
                <span className="owner-cell-title">{d.title ?? 'Untitled draft'}</span>
                <span className="c-ink-3 t-small">
                  <span className="t-mono">{d.shortId}</span>{' '}
                  <span className="owner-kind-badge">{OWNER_KIND_SHORT[d.kind]}</span>
                </span>
              </span>
              <StatusBadge status={d.status} />
            </Link>
          </li>
        ))}
      </ul>
      <Pager
        page={pages.page}
        summary={`${formatCount(data.total)} ${data.total === 1 ? 'deal' : 'deals'}`}
        nextCursor={data.nextCursor}
        noun="deals"
        onPrev={pages.prev}
        onNext={pages.next}
      />
    </>
  );
}
