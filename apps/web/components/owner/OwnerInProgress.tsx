'use client';

import {
  OWNER_PROGRESS_DEALS_SHOWN,
  OWNER_PROGRESS_GROUPS,
  type OwnerProgressGroup,
} from '@valueskins/shared';
import Link from 'next/link';
import { StatusBadge } from '@/components/deal/StatusBadge';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { at } from '@/lib/dealView';
import { formatCount } from '@/lib/format';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { useOwnerInProgress } from './ownerApi';

const LABEL = Object.fromEntries(OWNER_PROGRESS_GROUPS.map((g) => [g.key, g.label]));

/** "Today", "1 day" or "12 days" in the stage. */
export function daysText(days: number): string {
  if (days === 0) return 'Today';
  return days === 1 ? '1 day' : `${formatCount(days)} days`;
}

function GroupBlock({ group }: { group: OwnerProgressGroup }) {
  const label = LABEL[group.key] ?? group.key;
  return (
    <div className="owner-people">
      <h3 className="hm-h3">{label}</h3>
      <p className="hm-small owner-deleted">
        {group.count === 1 ? '1 deal' : `${formatCount(group.count)} deals`}, still owed{' '}
        <Money paise={group.owedPaise} creator="total" />
      </p>
      {group.count === 0 ? (
        <p className="owner-panel owner-empty">None</p>
      ) : (
        <>
          <div
            className="dt-wrap owner-deals-wrap"
            tabIndex={0}
            role="region"
            aria-label={`${label} table`}
          >
            <table className="dt dt-stack">
              <thead>
                <tr>
                  <th scope="col">Deal</th>
                  <th scope="col">Status</th>
                  <th scope="col">Brand</th>
                  <th scope="col">Creator</th>
                  <th scope="col">Still owed</th>
                  <th scope="col">Days in this stage</th>
                </tr>
              </thead>
              <tbody>
                {group.deals.map((deal) => (
                  <tr key={deal.id}>
                    <td data-label="Deal">
                      <div className="min-w-0">
                        <Link href={`/owner/deals/${deal.id}`} className="idc t-mono">
                          {deal.shortId}
                        </Link>
                        <p className="owner-cell-title">{deal.title ?? 'Untitled draft'}</p>
                      </div>
                    </td>
                    <td data-label="Status">
                      <StatusBadge status={deal.status} />
                    </td>
                    <td data-label="Brand">{at(deal.brandUsername)}</td>
                    <td data-label="Creator">
                      {deal.creatorUsername ? (
                        at(deal.creatorUsername)
                      ) : (
                        <span className="c-ink-3">None yet</span>
                      )}
                    </td>
                    <td data-label="Still owed" className="num">
                      <Money paise={deal.owedPaise} creator="total" />
                    </td>
                    <td data-label="Days in this stage" className="num">
                      {daysText(deal.daysInStage)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {group.count > group.deals.length ? (
            <p className="hm-small">
              Showing the {formatCount(group.deals.length)} that have waited longest, of{' '}
              {formatCount(group.count)}. The most shown in a group is{' '}
              {formatCount(OWNER_PROGRESS_DEALS_SHOWN)}.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

/**
 * Money in progress (SPEC 12a): what creators are still owed on deals whose ValueSkins fee is paid,
 * by stage. Always right now, so the date range does not apply; hidden deals are left out.
 */
export function OwnerInProgress() {
  const query = useOwnerInProgress();
  useOwnerSessionExpiry(query.error);
  const data = query.data;
  return (
    <section className="owner-section" aria-labelledby="owner-progress-heading">
      <div className="owner-section-head">
        <h2 id="owner-progress-heading" className="hm-h3">
          Money in progress
        </h2>
        <p className="hm-small">
          Right now, so the date range does not apply. What creators are still owed on deals whose
          ValueSkins fee is paid, by stage. Hidden deals are left out.
        </p>
      </div>
      {query.isError ? (
        <LoadError
          title="We could not load money in progress"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : !data ? (
        <div
          className="owner-panel"
          role="status"
          aria-busy="true"
          aria-label="Loading money in progress"
        >
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="mt-3 h-5 w-1/2" />
          <Skeleton className="mt-3 h-5 w-3/4" />
        </div>
      ) : (
        <>
          <dl className="owner-cards">
            <div className="owner-card">
              <dt className="owner-card-label">Deals in progress</dt>
              <dd className="owner-card-value hm-num">{formatCount(data.totalCount)}</dd>
              <dd className="hm-small">Fee paid, creator not fully paid yet</dd>
            </div>
            <div className="owner-card">
              <dt className="owner-card-label">Still owed to creators</dt>
              <dd className="owner-card-value hm-num">
                <Money paise={data.totalOwedPaise} creator="total" />
              </dd>
              <dd className="hm-small">All the groups below together</dd>
            </div>
          </dl>
          {data.totalCount === 0 ? (
            <p className="owner-panel owner-empty">Nothing is owed right now</p>
          ) : null}
          {data.groups.map((group) => (
            <GroupBlock key={group.key} group={group} />
          ))}
        </>
      )}
    </section>
  );
}
