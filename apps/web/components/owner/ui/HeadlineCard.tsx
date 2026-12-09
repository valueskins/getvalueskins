'use client';

import type { ReactNode } from 'react';
import { Line, LineChart, ResponsiveContainer } from 'recharts';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { Change } from './Change';
import { InfoTip } from './InfoTip';

export interface HeadlineCardProps {
  label: string;
  /** The definition, shown in the information tooltip. */
  info: string;
  /** The value, already formatted. */
  value?: ReactNode;
  /** One line of small text under the value, such as the deals by type. */
  sub?: ReactNode;
  /** The numbers behind `value` and the previous period's, for the change line. */
  current?: number;
  previous?: number | null;
  lowerIsBetter?: boolean;
  /** The value over the range, oldest first, for the sparkline. A null is a gap. */
  series?: (number | null)[];
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}

/** A headline number card (docs/DESIGN.md section 5.13). */
export function HeadlineCard({
  label,
  info,
  value,
  sub,
  current,
  previous,
  lowerIsBetter,
  series,
  loading,
  error,
  onRetry,
}: HeadlineCardProps) {
  if (error) {
    return (
      <div className="owner-headline">
        <LoadError
          title={`We could not load ${label}`}
          error={error}
          onRetry={onRetry ?? (() => undefined)}
        />
      </div>
    );
  }
  if (loading) {
    return (
      <div
        className="owner-headline"
        role="status"
        aria-busy="true"
        aria-label={`Loading ${label}`}
      >
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-2 h-8 w-2/3" />
        <Skeleton className="mt-2 h-10 w-full" />
      </div>
    );
  }
  const points = (series ?? []).map((v, i) => ({ i, v }));
  return (
    <div className="owner-headline">
      <p className="owner-headline-label">
        {label}
        <InfoTip label={label}>{info}</InfoTip>
      </p>
      <p className="owner-headline-value">{value}</p>
      {sub ? <p className="owner-headline-sub">{sub}</p> : null}
      <p className="owner-headline-change">
        {current === undefined ? null : (
          <Change current={current} previous={previous} lowerIsBetter={lowerIsBetter} />
        )}
      </p>
      <div className="owner-spark" aria-hidden="true">
        {points.length >= 2 ? (
          <ResponsiveContainer width="100%" height={40}>
            <LineChart data={points}>
              <Line
                type="monotone"
                dataKey="v"
                stroke="var(--hm-ink-2)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : null}
      </div>
    </div>
  );
}
