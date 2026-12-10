import { useId, type ReactNode } from 'react';
import { ResponsiveContainer } from 'recharts';
import { InfoTip } from './InfoTip';

/** The colours a chart series always has (docs/DESIGN.md section 5.13). */
export const OWNER_CHART_COLOURS = {
  valueskins: 'var(--hm-accent)',
  creator: 'var(--hm-lime)',
  gst: 'var(--hm-ink-3)',
  dealValue: 'var(--hm-ink)',
} as const;

export const OWNER_GRID_COLOUR = 'var(--hm-line)';

/**
 * A chart with a title and an information tooltip. With fewer than 2 data points the chart is not
 * drawn: `fallbackValue` shows in large text instead. `summary` is one sentence for screen readers
 * on what the chart shows; the card points to it with `aria-describedby`.
 */
export function ChartCard({
  title,
  info,
  pointCount,
  fallbackValue,
  height = 280,
  summary,
  children,
}: {
  title: string;
  info?: string;
  pointCount: number;
  fallbackValue?: ReactNode;
  height?: number;
  summary?: string;
  /** One Recharts chart; it is wrapped in a responsive container. */
  children: ReactNode;
}) {
  const summaryId = useId();
  return (
    <section
      className="owner-chart-card"
      aria-label={title}
      aria-describedby={summary ? summaryId : undefined}
    >
      <h2 className="owner-chart-title">
        {title}
        {info ? <InfoTip label={title}>{info}</InfoTip> : null}
      </h2>
      {summary ? (
        <p id={summaryId} className="sr-only">
          {summary}
        </p>
      ) : null}
      {pointCount < 2 ? (
        <div className="owner-chart-empty">
          {fallbackValue !== undefined ? <p className="owner-chart-big">{fallbackValue}</p> : null}
          <p>More history appears as deals come in.</p>
        </div>
      ) : (
        <div className="owner-chart-body" style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            {children as React.ReactElement}
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
