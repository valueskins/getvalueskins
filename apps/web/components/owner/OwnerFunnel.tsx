'use client';

import {
  OWNER_FUNNEL_STAGES,
  type OwnerDateRange,
  type OwnerFunnelResponse,
  type OwnerFunnelStageKey,
} from '@valueskins/shared';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatCount } from '@/lib/format';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { useOwnerFunnel } from './ownerApi';

const LABEL = Object.fromEntries(OWNER_FUNNEL_STAGES.map((s) => [s.key, s.label])) as Record<
  OwnerFunnelStageKey,
  string
>;

/** "1.5 days", "1 day" or "No deals yet" for an average number of days. */
export function averageDaysText(days: number | null): string {
  if (days === null) return 'No deals yet';
  return days === 1 ? '1 day' : `${days.toLocaleString('en-IN')} days`;
}

function averageText(value: number | null): string {
  return value === null ? 'No deals yet' : value.toLocaleString('en-IN');
}

function Funnel({ data }: { data: OwnerFunnelResponse }) {
  const top = data.stages[0]?.count ?? 0;
  return (
    <>
      <div
        className="dt-wrap owner-deals-wrap"
        tabIndex={0}
        role="region"
        aria-label="Deal funnel table"
      >
        <table className="dt dt-stack">
          <thead>
            <tr>
              <th scope="col">Stage</th>
              <th scope="col">Deals</th>
              <th scope="col">Of the stage before</th>
              <th scope="col">
                <span className="sr-only">Share of deals drafted</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.stages.map((stage) => (
              <tr key={stage.key}>
                <th scope="row" data-label="Stage">
                  {stage.label}
                </th>
                <td data-label="Deals" className="num hm-num">
                  {formatCount(stage.count)}
                </td>
                <td data-label="Of the stage before" className="num hm-num">
                  {stage.conversionPercent === null ? (
                    <span className="c-ink-3">-</span>
                  ) : (
                    `${stage.conversionPercent}%`
                  )}
                </td>
                <td data-label="Share of deals drafted" aria-hidden="true">
                  <span className="owner-funnel-bar">
                    <span
                      className="owner-funnel-fill"
                      style={{ width: `${top === 0 ? 0 : Math.round((stage.count * 100) / top)}%` }}
                    />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="owner-people">
        <h3 className="hm-h3">Cancelled deals</h3>
        {data.cancelled.total === 0 ? (
          <p className="owner-panel owner-empty">No cancelled deals</p>
        ) : (
          <div
            className="dt-wrap owner-deals-wrap"
            tabIndex={0}
            role="region"
            aria-label="Cancelled deals table"
          >
            <table className="dt dt-stack">
              <thead>
                <tr>
                  <th scope="col">Cancelled from</th>
                  <th scope="col">Deals</th>
                </tr>
              </thead>
              <tbody>
                {data.cancelled.byStage.map((row) => (
                  <tr key={row.key}>
                    <th scope="row" data-label="Cancelled from">
                      {row.label}
                    </th>
                    <td data-label="Deals" className="num hm-num">
                      {formatCount(row.count)}
                    </td>
                  </tr>
                ))}
                <tr>
                  <th scope="row" data-label="Cancelled from">
                    All cancelled deals
                  </th>
                  <td data-label="Deals" className="num hm-num">
                    {formatCount(data.cancelled.total)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="owner-people">
        <h3 className="hm-h3">Averages</h3>
        <dl className="owner-cards">
          <div className="owner-card">
            <dt className="owner-card-label">Applications per published deal</dt>
            <dd className="owner-card-value hm-num">
              {averageText(data.averages.applicationsPerPublishedDeal)}
            </dd>
          </div>
          <div className="owner-card">
            <dt className="owner-card-label">Revision requests per deal</dt>
            <dd className="owner-card-value hm-num">
              {averageText(data.averages.revisionRequestsPerDeal)}
            </dd>
            <dd className="hm-small">Deals that reached content uploaded</dd>
          </div>
        </dl>
        <div
          className="dt-wrap owner-deals-wrap"
          tabIndex={0}
          role="region"
          aria-label="Days between stages table"
        >
          <table className="dt dt-stack">
            <thead>
              <tr>
                <th scope="col">From</th>
                <th scope="col">To</th>
                <th scope="col">Average time</th>
                <th scope="col">Deals</th>
              </tr>
            </thead>
            <tbody>
              {data.averages.daysBetweenStages.map((pair) => (
                <tr key={`${pair.from}-${pair.to}`}>
                  <td data-label="From">{LABEL[pair.from]}</td>
                  <td data-label="To">{LABEL[pair.to]}</td>
                  <td data-label="Average time" className="num hm-num">
                    {averageDaysText(pair.days)}
                  </td>
                  <td data-label="Deals" className="num hm-num">
                    {formatCount(pair.deals)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

/**
 * The deal funnel (SPEC 12a): deals created in the range, and how far each got. A deal counts at
 * every stage it ever reached. Hidden deals are left out.
 */
export function OwnerFunnel({ range }: { range: OwnerDateRange | null }) {
  const query = useOwnerFunnel(range);
  useOwnerSessionExpiry(query.error);
  const data = query.data;
  return (
    <section className="owner-section" aria-labelledby="owner-funnel-heading">
      <div className="owner-section-head">
        <h2 id="owner-funnel-heading" className="hm-h3">
          Deal funnel
        </h2>
        <p className="hm-small">
          Deals created in the range, dates in India Standard Time. A deal counts at every stage it
          reached. Deleted drafts are not counted, so Drafted is a lower number than the drafts ever
          made. Hidden deals are left out.
        </p>
      </div>
      {query.isError ? (
        <LoadError
          title="We could not load the deal funnel"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : !data ? (
        <div
          className="owner-cards"
          role="status"
          aria-busy="true"
          aria-label="Loading the deal funnel"
        >
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="owner-card">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-2 h-7 w-1/2" />
            </div>
          ))}
        </div>
      ) : data.stages[0]?.count === 0 ? (
        <p className="owner-panel owner-empty">No deals were created in this range</p>
      ) : (
        <Funnel data={data} />
      )}
    </section>
  );
}
