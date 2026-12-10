import {
  OWNER_AGE_BANDS,
  OWNER_FOLLOWER_BANDS,
  OWNER_NOT_GIVEN,
  OWNER_OTHER_CITIES,
  OWNER_USERS_PAGE,
  currentAge,
  owedPaise,
  ownerBucketKeys,
  ownerRangeDays,
  ownerSeriesBucket,
  todayIST,
  type OwnerBand,
  type OwnerBrandListQuery,
  type OwnerBrandListResponse,
  type OwnerBrandRow,
  type OwnerBreakdownItem,
  type OwnerCreatorListQuery,
  type OwnerCreatorListResponse,
  type OwnerCreatorRow,
  type OwnerDateRange,
  type OwnerKindFilter,
  ownerKindOf,
  type OwnerUsersSummaryResponse,
  type UserRole,
} from '@valueskins/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { escapeLike } from '../admin/dealActivity.js';
import { AppError } from '../errors/AppError.js';
import { db } from '../db/client.js';
import { applications, brandBilling, deals, users } from '../db/schema/index.js';
import { decodeCursor, encodeCursor } from '../deals/cursor.js';
import { iso } from '../deals/dealView.js';
import { upiIdSavedSql } from '../payout/payoutUpi.service.js';
import { notHiddenFromOwner } from './hidden.js';
import { kindCondition } from './kind.js';
import { istMonthOf, monthsBetween, ownerRangeInstants } from './range.js';
import { toSafeInteger } from './summary.js';
import { bucketOf } from './trends.js';

/** How many cities the creators breakdown names before it groups the rest (SPEC 12a). */
const TOP_CITIES = 15;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Deals whose fee is paid but the deal is not finished: the creator is still owed (SPEC 12a). */
export const OWED_STATUSES = [
  'COMMISSION_PAID',
  'ADVANCE_PAID',
  'PRODUCT_RECEIVED',
  'CONTENT_UPLOADED',
  'REVISION_REQUESTED',
  'APPROVED',
] as const;

const GENDER_LABEL: Record<string, string> = {
  MALE: 'Male',
  FEMALE: 'Female',
  OTHER: 'Other',
  PREFER_NOT_TO_SAY: 'Prefer not to say',
};

const live = isNull(users.deletedAt);

/** The sign-up conditions shared by every query of the section: role, and the range on `created_at`. */
function roleAndRange(role: UserRole, range: OwnerDateRange | null): SQL {
  const conditions: SQL[] = [eq(users.role, role)];
  const instants = ownerRangeInstants(range);
  if (instants)
    conditions.push(gte(users.createdAt, instants.start), lt(users.createdAt, instants.end));
  return and(...conditions)!;
}

const liveCount = (extra?: SQL) =>
  extra
    ? sql<string>`(count(*) filter (where ${users.deletedAt} is null and ${extra}))::text`
    : sql<string>`(count(*) filter (where ${users.deletedAt} is null))::text`;

/** The totals every group of people has (SPEC 12a). `now` is the API clock. */
function totalColumns(now: Date) {
  const since = (days: number) => new Date(now.getTime() - days * DAY_MS);
  return {
    total: liveCount(),
    deleted: sql<string>`(count(*) filter (where ${users.deletedAt} is not null))::text`,
    onboarded: liveCount(sql`${users.onboardingCompletedAt} is not null`),
    emailVerified: liveCount(sql`${users.emailVerifiedAt} is not null`),
    active7Days: liveCount(sql`${users.lastActiveAt} >= ${since(7)}`),
    active30Days: liveCount(sql`${users.lastActiveAt} >= ${since(30)}`),
  };
}

/** A `YYYY-MM` month in India Standard Time. */
const SIGNUP_MONTH = sql<string>`to_char(${users.createdAt} at time zone 'Asia/Kolkata', 'YYYY-MM')`;

/**
 * The age today, worked out in SQL like `currentAge`: the age given plus the whole years since it
 * was given, in UTC. Null when no age was given.
 */
function ageNowSql(now: Date): SQL<number> {
  return sql<number>`(${users.age} + date_part('year', age(${now}::timestamptz at time zone 'utc', ${users.ageRecordedAt} at time zone 'utc'))::int)`;
}

/** One `count(*) filter` column per band of a number, among the people who are not deleted. */
function bandColumns(prefix: string, value: SQL, bands: readonly OwnerBand[]) {
  const columns: Record<string, SQL<string>> = {};
  for (const band of bands) {
    const upper = band.max === null ? sql`true` : sql`${value} <= ${band.max}`;
    columns[`${prefix}${band.key}`] = liveCount(sql`${value} >= ${band.min} and ${upper}`);
  }
  return columns;
}

/** The band lines of a breakdown, then "Not given" for everyone the bands did not hold. */
function bandItems(
  row: Record<string, string>,
  prefix: string,
  bands: readonly OwnerBand[],
  total: number,
  notGivenLabel: string,
): OwnerBreakdownItem[] {
  const items = bands.map((band) => ({
    label: band.label,
    count: toSafeInteger(row[`${prefix}${band.key}`] ?? 0),
  }));
  const named = items.reduce((sum, item) => sum + item.count, 0);
  return [...items, { label: notGivenLabel, count: total - named }];
}

async function creatorBreakdowns(range: OwnerDateRange | null, now: Date, total: number) {
  const base = roleAndRange('CREATOR', range);
  const ageNow = ageNowSql(now);

  const [row] = await db
    .select({
      upiSaved: liveCount(upiIdSavedSql),
      male: liveCount(sql`${users.gender} = 'MALE'`),
      female: liveCount(sql`${users.gender} = 'FEMALE'`),
      other: liveCount(sql`${users.gender} = 'OTHER'`),
      preferNot: liveCount(sql`${users.gender} = 'PREFER_NOT_TO_SAY'`),
      ...bandColumns('age:', ageNow, OWNER_AGE_BANDS),
      ...bandColumns('followers:', sql`${users.followersCount}`, OWNER_FOLLOWER_BANDS),
    })
    .from(users)
    .where(base);
  const counts = (row ?? {}) as Record<string, string>;

  const cityKey = sql`lower(btrim(${users.city}))`;
  const cityRows = await db
    .select({
      // The spelling used most often; on a tie, the first in sort order.
      label: sql<string>`mode() within group (order by btrim(${users.city}))`,
      n: count(),
    })
    .from(users)
    .where(and(base, live, isNotNull(users.city), sql`btrim(${users.city}) <> ''`))
    .groupBy(cityKey)
    .orderBy(desc(count()), asc(cityKey));
  const cityItems = cityRows.slice(0, TOP_CITIES).map((r) => ({ label: r.label, count: r.n }));
  const otherCities = cityRows.slice(TOP_CITIES).reduce((sum, r) => sum + r.n, 0);
  const withCity = cityRows.reduce((sum, r) => sum + r.n, 0);
  const byCity = [
    ...cityItems,
    ...(otherCities > 0 ? [{ label: OWNER_OTHER_CITIES, count: otherCities }] : []),
    ...(total - withCity > 0 ? [{ label: OWNER_NOT_GIVEN, count: total - withCity }] : []),
  ];

  const genders = [
    { label: GENDER_LABEL.MALE!, count: toSafeInteger(counts.male ?? 0) },
    { label: GENDER_LABEL.FEMALE!, count: toSafeInteger(counts.female ?? 0) },
    { label: GENDER_LABEL.OTHER!, count: toSafeInteger(counts.other ?? 0) },
    { label: GENDER_LABEL.PREFER_NOT_TO_SAY!, count: toSafeInteger(counts.preferNot ?? 0) },
  ];
  const withGender = genders.reduce((sum, g) => sum + g.count, 0);

  return {
    upiSaved: toSafeInteger(counts.upiSaved ?? 0),
    byCity,
    byGender: [...genders, { label: OWNER_NOT_GIVEN, count: total - withGender }],
    byAge: bandItems(counts, 'age:', OWNER_AGE_BANDS, total, OWNER_NOT_GIVEN),
    byFollowers: bandItems(counts, 'followers:', OWNER_FOLLOWER_BANDS, total, 'Not known'),
  };
}

async function brandBreakdowns(range: OwnerDateRange | null, total: number) {
  const base = roleAndRange('BRAND', range);
  const [row] = await db
    .select({
      billingAdded: liveCount(
        sql`exists (select 1 from ${brandBilling} where ${brandBilling.userId} = ${users.id})`,
      ),
      gstinAdded: liveCount(
        sql`exists (select 1 from ${brandBilling} where ${brandBilling.userId} = ${users.id} and ${brandBilling.gstin} is not null)`,
      ),
      // Written out with aliases: a deals subquery inside a users query must not leave a column bare.
      postedDeal: liveCount(
        sql`exists (select 1 from deals d where d.brand_id = "users"."id" and d.published_at is not null and not exists (select 1 from owner_hidden_deals h where h.deal_id = d.id))`,
      ),
    })
    .from(users)
    .where(base);

  const stateRows = await db
    .select({ state: brandBilling.billingState, n: count() })
    .from(users)
    .innerJoin(brandBilling, eq(brandBilling.userId, users.id))
    .where(and(base, live))
    .groupBy(brandBilling.billingState)
    .orderBy(desc(count()), asc(brandBilling.billingState));
  const withBilling = stateRows.reduce((sum, r) => sum + r.n, 0);

  return {
    billingAdded: toSafeInteger(row?.billingAdded ?? 0),
    gstinAdded: toSafeInteger(row?.gstinAdded ?? 0),
    postedDeal: toSafeInteger(row?.postedDeal ?? 0),
    byBillingState: [
      ...stateRows.map((r) => ({ label: r.state, count: r.n })),
      ...(total - withBilling > 0 ? [{ label: 'No billing yet', count: total - withBilling }] : []),
    ],
  };
}

/**
 * GET /api/owner/users/summary (SPEC 12a): creators and brands that signed up in the range. Deleted
 * accounts are only a count; every other figure is for accounts that are not deleted.
 */
export async function ownerUsersSummary(
  range: OwnerDateRange | null,
  now: Date,
): Promise<OwnerUsersSummaryResponse> {
  const totals = async (role: UserRole) => {
    const [row] = await db.select(totalColumns(now)).from(users).where(roleAndRange(role, range));
    return {
      total: toSafeInteger(row?.total ?? 0),
      deleted: toSafeInteger(row?.deleted ?? 0),
      onboarded: toSafeInteger(row?.onboarded ?? 0),
      emailVerified: toSafeInteger(row?.emailVerified ?? 0),
      active7Days: toSafeInteger(row?.active7Days ?? 0),
      active30Days: toSafeInteger(row?.active30Days ?? 0),
    };
  };
  const [creatorTotals, brandTotals] = await Promise.all([totals('CREATOR'), totals('BRAND')]);
  const [creatorMore, brandMore] = await Promise.all([
    creatorBreakdowns(range, now, creatorTotals.total),
    brandBreakdowns(range, brandTotals.total),
  ]);

  const instants = ownerRangeInstants(range);
  const dated: SQL[] = [inArray(users.role, ['CREATOR', 'BRAND']), live];
  if (instants) dated.push(gte(users.createdAt, instants.start), lt(users.createdAt, instants.end));
  const monthRows = await db
    .select({ month: SIGNUP_MONTH, role: users.role, n: count() })
    .from(users)
    .where(and(...dated))
    .groupBy(SIGNUP_MONTH, users.role);
  const [first] = await db
    .select({ at: sql<Date | null>`min(${users.createdAt})` })
    .from(users)
    .where(and(...dated));

  const currentMonth = istMonthOf(now);
  const firstAt = first?.at ? new Date(first.at) : null;
  const series = await signupSeries(range, firstAt, now);
  const firstMonth = range ? range.from.slice(0, 7) : firstAt ? istMonthOf(firstAt) : null;
  const lastMonth =
    range && range.to.slice(0, 7) < currentMonth ? range.to.slice(0, 7) : currentMonth;
  const perMonth = new Map<string, { creators: number; brands: number }>();
  for (const r of monthRows) {
    const entry = perMonth.get(r.month) ?? { creators: 0, brands: 0 };
    if (r.role === 'CREATOR') entry.creators = r.n;
    else entry.brands = r.n;
    perMonth.set(r.month, entry);
  }

  return {
    range: { from: range?.from ?? null, to: range?.to ?? null },
    creators: { ...creatorTotals, ...creatorMore },
    brands: { ...brandTotals, ...brandMore },
    months: firstMonth
      ? monthsBetween(firstMonth, lastMonth).map((month) => ({
          month,
          creators: perMonth.get(month)?.creators ?? 0,
          brands: perMonth.get(month)?.brands ?? 0,
        }))
      : [],
    series,
  };
}

/**
 * Sign-ups per day, week or month (the money series' rule, SPEC 12a), with empty ones as 0. All
 * time runs from the first sign-up to today. Deleted accounts are not counted.
 */
async function signupSeries(
  range: OwnerDateRange | null,
  firstAt: Date | null,
  now: Date,
): Promise<OwnerUsersSummaryResponse['series']> {
  const span = range ?? (firstAt ? { from: todayIST(firstAt), to: todayIST(now) } : null);
  if (!span) return { bucket: 'month', points: [] };
  const bucket = ownerSeriesBucket(ownerRangeDays(span));
  const key = bucketOf(users.createdAt, bucket);
  const instants = ownerRangeInstants(span)!;
  const rows = await db
    .select({ key, role: users.role, n: count() })
    .from(users)
    .where(
      and(
        inArray(users.role, ['CREATOR', 'BRAND']),
        live,
        gte(users.createdAt, instants.start),
        lt(users.createdAt, instants.end),
      ),
    )
    .groupBy(key, users.role);
  const byKey = new Map<string, { creators: number; brands: number }>();
  for (const r of rows) {
    const entry = byKey.get(r.key) ?? { creators: 0, brands: 0 };
    if (r.role === 'CREATOR') entry.creators = r.n;
    else entry.brands = r.n;
    byKey.set(r.key, entry);
  }
  return {
    bucket,
    points: ownerBucketKeys(span, bucket).map((start) => ({
      start,
      creators: byKey.get(start)?.creators ?? 0,
      brands: byKey.get(start)?.brands ?? 0,
    })),
  };
}

/**
 * The deal figure a people list is ranked by (SPEC 12a), for the user of the row, following the
 * deal type and leaving hidden deals out, on the same terms as `creatorFigures` and `brandFigures`.
 * Written with aliases, because it runs inside a query on `users`.
 */
function rankValue(sort: 'earned' | 'completed' | 'spend', kind: OwnerKindFilter): SQL<string> {
  const ofKind = kind === 'ALL' ? sql`` : sql` and d.kind = ${kind}`;
  const visible = sql`not exists (select 1 from owner_hidden_deals h where h.deal_id = d.id)`;
  if (sort === 'spend') {
    return sql<string>`coalesce((select sum(d.budget_paise) from deals d where d.brand_id = "users"."id" and d.commission_paid_at is not null and ${visible}${ofKind}), 0)`;
  }
  if (sort === 'earned') {
    return sql<string>`coalesce((select sum(d.creator_amount_paise) from deals d where d.creator_id = "users"."id" and d.status = 'COMPLETED' and ${visible}${ofKind}), 0)`;
  }
  return sql<string>`(select count(*) from deals d where d.creator_id = "users"."id" and d.status = 'COMPLETED' and ${visible}${ofKind})`;
}

/**
 * The order and the page condition of a people list. Newest is `users.id` descending (UUID version
 * 7). A ranked list is the figure descending, then the id, with the figure in the cursor.
 */
function listOrder(
  sort: 'newest' | 'earned' | 'completed' | 'spend',
  kind: OwnerKindFilter,
  rawCursor: string | undefined,
) {
  const after = rawCursor ? decodeCursor(rawCursor, { needsTime: false }) : null;
  if (sort === 'newest') {
    return {
      value: null,
      orderBy: [desc(users.id)],
      after: after ? lt(users.id, after.i) : undefined,
    };
  }
  if (after && after.v === undefined) throw new AppError('INVALID_CURSOR', 400, 'Invalid cursor');
  const value = rankValue(sort, kind);
  return {
    value,
    orderBy: [sql`${value} desc`, desc(users.id)],
    after: after
      ? sql`(${value} < ${after.v}::bigint or (${value} = ${after.v}::bigint and "users"."id" < ${after.i}::uuid))`
      : undefined,
  };
}

/** The sign-up conditions of a list, then the search; deleted accounts are never listed. */
function listWhere(role: UserRole, query: { from?: string; to?: string }, extra: SQL[]): SQL {
  const range = query.from && query.to ? { from: query.from, to: query.to } : null;
  return and(roleAndRange(role, range), live, ...extra)!;
}

export async function listOwnerCreators(
  query: OwnerCreatorListQuery,
  now: Date,
  pageSize: number = OWNER_USERS_PAGE,
): Promise<OwnerCreatorListResponse> {
  const filters: SQL[] = [];
  if (query.q) {
    const contains = `%${escapeLike(query.q)}%`;
    filters.push(or(ilike(users.username, contains), ilike(users.name, contains))!);
  }
  if (query.city) {
    filters.push(sql`lower(btrim(${users.city})) = lower(btrim(${query.city}))`);
  }
  if (query.onboarded === 'true') filters.push(isNotNull(users.onboardingCompletedAt));
  if (query.onboarded === 'false') filters.push(isNull(users.onboardingCompletedAt));
  const where = listWhere('CREATOR', query, filters);
  const kind = ownerKindOf(query);
  const order = listOrder(query.sort ?? 'newest', kind, query.cursor);
  const pageWhere = order.after ? and(where, order.after) : where;

  const [rows, [totalRow]] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        name: users.name,
        email: users.email,
        emailVerifiedAt: users.emailVerifiedAt,
        city: users.city,
        age: users.age,
        ageRecordedAt: users.ageRecordedAt,
        gender: users.gender,
        followers: users.followersCount,
        accountType: users.igAccountType,
        joinedAt: users.createdAt,
        onboardingCompletedAt: users.onboardingCompletedAt,
        lastActiveAt: users.lastActiveAt,
        // Only whether a UPI ID is saved: the ID itself is never selected here.
        upiSaved: upiIdSavedSql,
        rank: order.value ?? sql<string>`null`,
      })
      .from(users)
      .where(pageWhere)
      .orderBy(...order.orderBy)
      .limit(pageSize + 1),
    db.select({ n: count() }).from(users).where(where),
  ]);

  const page = rows.slice(0, pageSize);
  const ids = page.map((r) => r.id);
  const figures = await creatorFigures(ids, kind);
  const last = page[page.length - 1];

  const items = page.map((r): OwnerCreatorRow => {
    const f = figures.get(r.id);
    return {
      id: r.id,
      username: r.username,
      name: r.name,
      email: r.email,
      emailVerified: r.emailVerifiedAt !== null,
      city: r.city,
      age: r.age !== null && r.ageRecordedAt ? currentAge(r.age, r.ageRecordedAt, now) : null,
      gender: r.gender,
      followers: r.followers,
      accountType: r.accountType,
      joinedAt: r.joinedAt.toISOString(),
      onboarded: r.onboardingCompletedAt !== null,
      lastActiveAt: iso(r.lastActiveAt),
      upiSaved: r.upiSaved,
      applicationsSent: f?.applications ?? 0,
      dealsConfirmed: f?.confirmed ?? 0,
      dealsCompleted: f?.completed ?? 0,
      totalEarnedPaise: f?.earned ?? 0,
      amountOwedPaise: f?.owed ?? 0,
    };
  });
  return {
    kind,
    items,
    nextCursor: rows.length > pageSize && last ? nextCursorOf(last) : null,
    total: totalRow?.n ?? 0,
  };
}

/** The cursor after a row: its id, and for a ranked list its figure. */
function nextCursorOf(row: { id: string; rank: string | null }): string {
  return encodeCursor(row.rank === null ? { i: row.id } : { i: row.id, v: String(row.rank) });
}

/**
 * The deal figures of these creators (SPEC 12a), one query for the page. Hidden deals are left out
 * of every one of them, applications on hidden deals included.
 */
async function creatorFigures(ids: string[], kind: OwnerKindFilter) {
  const figures = new Map<
    string,
    { applications: number; confirmed: number; completed: number; earned: number; owed: number }
  >();
  if (ids.length === 0) return figures;

  const owedStatuses = sql.join(
    OWED_STATUSES.map((s) => sql`${s}`),
    sql`, `,
  );
  // The payments a creator confirmed on one deal; a disputed record never counts. The deal's id is
  // named in full because drizzle leaves the table name off a column of a one-table query, and a
  // bare `id` would mean the payment's own.
  const confirmedPaid = sql<string>`coalesce((select sum(dp.amount_paise) from direct_payments dp where dp.deal_id = "deals"."id" and dp.confirmed_at is not null and dp.disputed_at is null), 0)::text`;

  const [dealRows, owedRows, applicationRows] = await Promise.all([
    db
      .select({
        creatorId: deals.creatorId,
        confirmed: sql<string>`count(*)::text`,
        completed: sql<string>`(count(*) filter (where ${deals.status} = 'COMPLETED'))::text`,
        earned: sql<string>`coalesce(sum(${deals.creatorAmountPaise}) filter (where ${deals.status} = 'COMPLETED'), 0)::text`,
      })
      .from(deals)
      .where(and(inArray(deals.creatorId, ids), notHiddenFromOwner, kindCondition(kind)))
      .groupBy(deals.creatorId),
    // One row for each deal the creator is still owed on; the amount is worked out in money.ts.
    db
      .select({
        creatorId: deals.creatorId,
        creatorAmountPaise: deals.creatorAmountPaise,
        confirmedPaid,
      })
      .from(deals)
      .where(
        and(
          inArray(deals.creatorId, ids),
          notHiddenFromOwner,
          kindCondition(kind),
          sql`${deals.status} in (${owedStatuses})`,
        ),
      ),
    db
      .select({ creatorId: applications.creatorId, n: count() })
      .from(applications)
      .innerJoin(deals, eq(deals.id, applications.dealId))
      .where(and(inArray(applications.creatorId, ids), notHiddenFromOwner, kindCondition(kind)))
      .groupBy(applications.creatorId),
  ]);

  for (const id of ids) {
    figures.set(id, { applications: 0, confirmed: 0, completed: 0, earned: 0, owed: 0 });
  }
  for (const r of dealRows) {
    const f = r.creatorId ? figures.get(r.creatorId) : undefined;
    if (!f) continue;
    f.confirmed = toSafeInteger(r.confirmed);
    f.completed = toSafeInteger(r.completed);
    f.earned = toSafeInteger(r.earned);
  }
  for (const r of owedRows) {
    const f = r.creatorId ? figures.get(r.creatorId) : undefined;
    if (f) f.owed += owedPaise(r.creatorAmountPaise ?? 0, toSafeInteger(r.confirmedPaid));
  }
  for (const r of applicationRows) {
    const f = figures.get(r.creatorId);
    if (f) f.applications = r.n;
  }
  return figures;
}

export async function listOwnerBrands(
  query: OwnerBrandListQuery,
  pageSize: number = OWNER_USERS_PAGE,
): Promise<OwnerBrandListResponse> {
  const filters: SQL[] = [];
  if (query.q) {
    const contains = `%${escapeLike(query.q)}%`;
    filters.push(
      or(
        ilike(users.username, contains),
        ilike(users.name, contains),
        ilike(brandBilling.billingName, contains),
      )!,
    );
  }
  const where = listWhere('BRAND', query, filters);
  const kind = ownerKindOf(query);
  const order = listOrder(query.sort ?? 'newest', kind, query.cursor);
  const pageWhere = order.after ? and(where, order.after) : where;

  const [rows, [totalRow]] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        name: users.name,
        email: users.email,
        emailVerifiedAt: users.emailVerifiedAt,
        billingName: brandBilling.billingName,
        billingState: brandBilling.billingState,
        gstin: brandBilling.gstin,
        website: users.website,
        joinedAt: users.createdAt,
        onboardingCompletedAt: users.onboardingCompletedAt,
        lastActiveAt: users.lastActiveAt,
        rank: order.value ?? sql<string>`null`,
      })
      .from(users)
      .leftJoin(brandBilling, eq(brandBilling.userId, users.id))
      .where(pageWhere)
      .orderBy(...order.orderBy)
      .limit(pageSize + 1),
    db
      .select({ n: count() })
      .from(users)
      .leftJoin(brandBilling, eq(brandBilling.userId, users.id))
      .where(where),
  ]);

  const page = rows.slice(0, pageSize);
  const figures = await brandFigures(
    page.map((r) => r.id),
    kind,
  );
  const last = page[page.length - 1];

  const items = page.map((r): OwnerBrandRow => {
    const f = figures.get(r.id);
    return {
      id: r.id,
      username: r.username,
      name: r.name,
      email: r.email,
      emailVerified: r.emailVerifiedAt !== null,
      billingName: r.billingName,
      billingState: r.billingState,
      gstin: r.gstin,
      website: r.website,
      joinedAt: r.joinedAt.toISOString(),
      onboarded: r.onboardingCompletedAt !== null,
      lastActiveAt: iso(r.lastActiveAt),
      dealsPosted: f?.posted ?? 0,
      dealsFeePaid: f?.feePaid ?? 0,
      dealsCompleted: f?.completed ?? 0,
      dealsCancelled: f?.cancelled ?? 0,
      totalSpendPaise: f?.spend ?? 0,
      feesPaidPaise: f?.fees ?? 0,
    };
  });
  return {
    kind,
    items,
    nextCursor: rows.length > pageSize && last ? nextCursorOf(last) : null,
    total: totalRow?.n ?? 0,
  };
}

/**
 * The deal figures of these brands (SPEC 12a): hidden deals are left out. Total spend is the
 * budget of each fee-paid deal; the ValueSkins fee is inside the budget, so it is not added.
 */
async function brandFigures(ids: string[], kind: OwnerKindFilter) {
  const figures = new Map<
    string,
    {
      posted: number;
      feePaid: number;
      completed: number;
      cancelled: number;
      spend: number;
      fees: number;
    }
  >();
  if (ids.length === 0) return figures;
  const rows = await db
    .select({
      brandId: deals.brandId,
      posted: sql<string>`(count(*) filter (where ${deals.publishedAt} is not null))::text`,
      feePaid: sql<string>`(count(*) filter (where ${deals.commissionPaidAt} is not null))::text`,
      completed: sql<string>`(count(*) filter (where ${deals.status} = 'COMPLETED'))::text`,
      cancelled: sql<string>`(count(*) filter (where ${deals.status} = 'CANCELLED'))::text`,
      spend: sql<string>`coalesce(sum(${deals.budgetPaise}) filter (where ${deals.commissionPaidAt} is not null), 0)::text`,
      fees: sql<string>`coalesce(sum(${deals.commissionTotalPaise}) filter (where ${deals.commissionPaidAt} is not null), 0)::text`,
    })
    .from(deals)
    .where(and(inArray(deals.brandId, ids), notHiddenFromOwner, kindCondition(kind)))
    .groupBy(deals.brandId);
  for (const id of ids) {
    figures.set(id, { posted: 0, feePaid: 0, completed: 0, cancelled: 0, spend: 0, fees: 0 });
  }
  for (const r of rows) {
    const f = figures.get(r.brandId);
    if (!f) continue;
    f.posted = toSafeInteger(r.posted);
    f.feePaid = toSafeInteger(r.feePaid);
    f.completed = toSafeInteger(r.completed);
    f.cancelled = toSafeInteger(r.cancelled);
    f.spend = toSafeInteger(r.spend);
    f.fees = toSafeInteger(r.fees);
  }
  return figures;
}
