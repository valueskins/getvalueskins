import {
  OWNER_LEADERBOARD_ROWS,
  withCompetitionRanks,
  type OwnerDateRange,
  type OwnerKindFilter,
  type OwnerLeaderboardsResponse,
} from '@valueskins/shared';
import { and, asc, desc, eq, gte, isNotNull, lt, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../db/client.js';
import { deals, users } from '../db/schema/index.js';
import { notHiddenFromOwner } from './hidden.js';
import { kindCondition } from './kind.js';
import { ownerRangeInstants } from './range.js';
import { toSafeInteger } from './summary.js';

const brand = alias(users, 'leaderboard_brand');
const creator = alias(users, 'leaderboard_creator');

/** Fee-paid deals of the range, hidden deals left out. The range is on the date the fee was paid. */
function feePaidIn(range: OwnerDateRange | null, kind: OwnerKindFilter): SQL[] {
  const conditions: SQL[] = [isNotNull(deals.commissionPaidAt), notHiddenFromOwner];
  const ofKind = kindCondition(kind);
  if (ofKind) conditions.push(ofKind);
  const instants = ownerRangeInstants(range);
  if (instants) {
    conditions.push(
      gte(deals.commissionPaidAt, instants.start),
      lt(deals.commissionPaidAt, instants.end),
    );
  }
  return conditions;
}

/**
 * GET /api/owner/leaderboards?from=&to= (SPEC 12a): the top brands, creators and cities among the
 * fee-paid deals of the range. Brand spend is the budget, which already holds the ValueSkins fee.
 * Creators and cities count completed deals only. Equal values share a rank; the username, then
 * the id, decide the order inside a tie. A deleted person has no username and gets no link.
 */
export async function ownerLeaderboards(
  range: OwnerDateRange | null,
  kind: OwnerKindFilter = 'ALL',
): Promise<OwnerLeaderboardsResponse> {
  const feePaid = feePaidIn(range, kind);
  const completed = and(...feePaid, eq(deals.status, 'COMPLETED'), isNotNull(deals.creatorId))!;
  const limit = OWNER_LEADERBOARD_ROWS;

  // Each measure is ordered as a number and sent as text, so a large total is never sorted as text.
  const brandSpend = { order: sql`coalesce(sum(${deals.budgetPaise}), 0)` };
  const brandDeals = { order: sql`count(*)` };
  const creatorEarned = { order: sql`coalesce(sum(${deals.creatorAmountPaise}), 0)` };
  const creatorDeals = { order: sql`count(*)` };
  const cityKey = sql`lower(btrim(${creator.city}))`;

  const brandRows = (measure: { order: SQL }) =>
    db
      .select({
        id: brand.id,
        username: brand.username,
        deletedAt: brand.deletedAt,
        value: sql<string>`(${measure.order})::text`,
      })
      .from(deals)
      .innerJoin(brand, eq(brand.id, deals.brandId))
      .where(and(...feePaid))
      .groupBy(brand.id, brand.username, brand.deletedAt)
      .orderBy(desc(measure.order), asc(brand.username), asc(brand.id))
      .limit(limit);

  const creatorRows = (measure: { order: SQL }) =>
    db
      .select({
        id: creator.id,
        username: creator.username,
        deletedAt: creator.deletedAt,
        value: sql<string>`(${measure.order})::text`,
      })
      .from(deals)
      .innerJoin(creator, eq(creator.id, deals.creatorId))
      .where(completed)
      .groupBy(creator.id, creator.username, creator.deletedAt)
      .orderBy(desc(measure.order), asc(creator.username), asc(creator.id))
      .limit(limit);

  const [spend, brandCounts, earnings, creatorCounts, cities] = await Promise.all([
    brandRows(brandSpend),
    brandRows(brandDeals),
    creatorRows(creatorEarned),
    creatorRows(creatorDeals),
    db
      .select({
        key: cityKey,
        label: sql<string>`mode() within group (order by btrim(${creator.city}))`,
        n: sql<string>`count(*)::text`,
      })
      .from(deals)
      .innerJoin(creator, eq(creator.id, deals.creatorId))
      .where(
        and(
          completed,
          sql`${creator.deletedAt} is null`,
          isNotNull(creator.city),
          sql`btrim(${creator.city}) <> ''`,
        ),
      )
      .groupBy(cityKey)
      .orderBy(desc(sql`count(*)`), asc(cityKey))
      .limit(limit),
  ]);

  const person = (r: { id: string; username: string; deletedAt: Date | null }) => ({
    id: r.id,
    username: r.deletedAt ? null : r.username,
  });
  const money = (rows: typeof spend) =>
    withCompetitionRanks(
      rows.map((r) => ({ ...person(r), amountPaise: toSafeInteger(r.value) })),
      (r) => r.amountPaise,
    );
  const counts = (rows: typeof spend) =>
    withCompetitionRanks(
      rows.map((r) => ({ ...person(r), count: toSafeInteger(r.value) })),
      (r) => r.count,
    );

  return {
    kind,
    range: { from: range?.from ?? null, to: range?.to ?? null },
    brandsBySpend: money(spend),
    brandsByDeals: counts(brandCounts),
    creatorsByEarnings: money(earnings),
    creatorsByCompletedDeals: counts(creatorCounts),
    citiesByCompletedDeals: withCompetitionRanks(
      cities.map((r) => ({ city: r.label, count: toSafeInteger(r.n) })),
      (r) => r.count,
    ),
  };
}
