'use client';

import type {
  OwnerDateRange,
  OwnerLeaderboardCityRow,
  OwnerLeaderboardCountRow,
  OwnerLeaderboardMoneyRow,
} from '@valueskins/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { LoadError } from '@/components/ui/LoadError';
import { Money } from '@/components/ui/Money';
import { Skeleton } from '@/components/ui/Skeleton';
import { at } from '@/lib/dealView';
import { formatCount } from '@/lib/format';
import { useOwnerSessionExpiry } from './OwnerFrame';
import { useOwnerLeaderboards } from './ownerApi';
import { ownerFilterHref } from './ownerRange';

type Kind = 'brand' | 'creator';

function Board({
  title,
  valueHeading,
  empty,
  children,
  hasRows,
}: {
  title: string;
  valueHeading: string;
  empty: string;
  hasRows: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="owner-people">
      <h3 className="hm-h3">{title}</h3>
      {!hasRows ? (
        <p className="owner-panel owner-empty">{empty}</p>
      ) : (
        <div
          className="dt-wrap owner-deals-wrap"
          tabIndex={0}
          role="region"
          aria-label={`${title} table`}
        >
          <table className="dt dt-stack">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">{title.includes('cities') ? 'City' : 'Name'}</th>
                <th scope="col">{valueHeading}</th>
              </tr>
            </thead>
            <tbody>{children}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** The name of a person, linked to their row in the creators or brands list; none for a deleted one. */
function PersonCell({ kind, username }: { kind: Kind; username: string | null }) {
  const params = useSearchParams();
  if (!username) return <span className="c-ink-3">Deleted user</span>;
  const href = `${ownerFilterHref(params, { [kind === 'brand' ? 'bq' : 'cq']: username })}#owner-${kind}s-heading`;
  return (
    <Link href={href} scroll={false} className="owner-leaderboard-link">
      {at(username)}
    </Link>
  );
}

function PersonRows({
  kind,
  rows,
  money,
}: {
  kind: Kind;
  rows: Array<OwnerLeaderboardMoneyRow | OwnerLeaderboardCountRow>;
  money: boolean;
}) {
  return (
    <>
      {rows.map((row) => (
        <tr key={row.id}>
          <td data-label="Rank" className="num hm-num">
            {row.rank}
          </td>
          <td data-label="Name">
            <PersonCell kind={kind} username={row.username} />
          </td>
          <td data-label={money ? 'Amount' : 'Deals'} className="num hm-num">
            {'amountPaise' in row ? (
              <Money paise={row.amountPaise} creator={kind === 'creator' ? 'total' : undefined} />
            ) : (
              formatCount(row.count)
            )}
          </td>
        </tr>
      ))}
    </>
  );
}

function CityRows({ rows }: { rows: OwnerLeaderboardCityRow[] }) {
  const params = useSearchParams();
  return (
    <>
      {rows.map((row) => (
        <tr key={row.city}>
          <td data-label="Rank" className="num hm-num">
            {row.rank}
          </td>
          <td data-label="City">
            <Link
              href={`${ownerFilterHref(params, { city: row.city })}#owner-creators-heading`}
              scroll={false}
              className="owner-leaderboard-link"
            >
              {row.city}
            </Link>
          </td>
          <td data-label="Completed deals" className="num hm-num">
            {formatCount(row.count)}
          </td>
        </tr>
      ))}
    </>
  );
}

/**
 * The leaderboards (SPEC 12a): by the date the ValueSkins fee was paid. Brand spend is the budget,
 * which already holds the fee. Creators and cities count completed deals. Hidden deals are left out.
 */
export function OwnerLeaderboards({ range }: { range: OwnerDateRange | null }) {
  const query = useOwnerLeaderboards(range);
  useOwnerSessionExpiry(query.error);
  const data = query.data;
  return (
    <section className="owner-section" aria-labelledby="owner-leaderboards-heading">
      <div className="owner-section-head">
        <h2 id="owner-leaderboards-heading" className="hm-h3">
          Leaderboards
        </h2>
        <p className="hm-small">
          By the date the ValueSkins fee was paid, in India Standard Time. The top 10 of each. Brand
          spend is the deal budget, which already includes the fee. Creators and cities count
          completed deals only. Equal values share a rank. Hidden deals are left out.
        </p>
      </div>
      {query.isError ? (
        <LoadError
          title="We could not load the leaderboards"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : !data ? (
        <div
          className="owner-cards"
          role="status"
          aria-busy="true"
          aria-label="Loading the leaderboards"
        >
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="owner-card">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-2 h-7 w-1/2" />
            </div>
          ))}
        </div>
      ) : (
        <div className="owner-leaderboards">
          <Board
            title="Top brands by spend"
            valueHeading="Spend"
            empty="No brand paid a fee in this range"
            hasRows={data.brandsBySpend.length > 0}
          >
            <PersonRows kind="brand" rows={data.brandsBySpend} money />
          </Board>
          <Board
            title="Top brands by deals"
            valueHeading="Deals"
            empty="No brand paid a fee in this range"
            hasRows={data.brandsByDeals.length > 0}
          >
            <PersonRows kind="brand" rows={data.brandsByDeals} money={false} />
          </Board>
          <Board
            title="Top creators by earnings"
            valueHeading="Earned"
            empty="No creator finished a deal in this range"
            hasRows={data.creatorsByEarnings.length > 0}
          >
            <PersonRows kind="creator" rows={data.creatorsByEarnings} money />
          </Board>
          <Board
            title="Top creators by completed deals"
            valueHeading="Completed deals"
            empty="No creator finished a deal in this range"
            hasRows={data.creatorsByCompletedDeals.length > 0}
          >
            <PersonRows kind="creator" rows={data.creatorsByCompletedDeals} money={false} />
          </Board>
          <Board
            title="Top creator cities by completed deals"
            valueHeading="Completed deals"
            empty="No creator with a city finished a deal in this range"
            hasRows={data.citiesByCompletedDeals.length > 0}
          >
            <CityRows rows={data.citiesByCompletedDeals} />
          </Board>
        </div>
      )}
    </section>
  );
}
