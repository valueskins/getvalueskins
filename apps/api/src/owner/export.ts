import {
  DEAL_STATUS_LABEL,
  OWNER_ACCOUNT_TYPE_LABEL,
  OWNER_CSV_MAX_ROWS,
  OWNER_GENDER_LABEL,
  OWNER_INVOICE_LABEL,
  todayIST,
  type OwnerBrandListQuery,
  type OwnerCreatorListQuery,
  type OwnerDateRange,
  type OwnerDealListQuery,
  type OwnerKindFilter,
} from '@valueskins/shared';
import { AppError } from '../errors/AppError.js';
import { csvCount, csvMoney, toCsv, type CsvCell } from './csv.js';
import { listOwnerDeals } from './deals.js';
import { listOwnerBrands, listOwnerCreators } from './people.js';
import type { OwnerRazorpay } from './razorpayData.js';
import { ownerSummary } from './summary.js';

/** A file is built from pages of this size (the screen shows 25). */
const EXPORT_PAGE = 500;

/** A Razorpay figure that could not be loaded is never written as 0. */
const UNAVAILABLE_TEXT = 'Unavailable';

/** A date in India Standard Time as `YYYY-MM-DD`, or an empty cell. */
const day = (iso: string | null): CsvCell => (iso ? todayIST(new Date(iso)) : null);
const yesNo = (value: boolean): string => (value ? 'Yes' : 'No');
const onboarding = (done: boolean): string => (done ? 'Finished' : 'Not finished');

/** Every page of a list, newest first, refusing a file that would be too large. */
async function allRows<T>(
  page: (
    cursor: string | undefined,
  ) => Promise<{ items: T[]; nextCursor: string | null; total: number }>,
  maxRows: number,
): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | undefined;
  do {
    const result = await page(cursor);
    if (result.total > maxRows) {
      throw new AppError(
        'EXPORT_TOO_LARGE',
        413,
        `This file would have more than ${maxRows.toLocaleString('en-IN')} rows. Choose a shorter date range or add a filter.`,
      );
    }
    rows.push(...result.items);
    cursor = result.nextCursor ?? undefined;
  } while (cursor);
  return rows;
}

/** The deal table (SPEC 12a): every column on screen, for the filters on screen. */
export async function dealsCsv(
  query: Omit<OwnerDealListQuery, 'cursor'>,
  razorpay: OwnerRazorpay,
  maxRows: number = OWNER_CSV_MAX_ROWS,
): Promise<string> {
  const items = await allRows(
    (cursor) => listOwnerDeals({ ...query, cursor }, razorpay, EXPORT_PAGE),
    maxRows,
  );
  const razorpayCell = (d: (typeof items)[number], paise: number | null): CsvCell =>
    d.razorpayFeeUnavailable ? UNAVAILABLE_TEXT : csvMoney(paise);
  return toCsv(
    [
      'Deal',
      'Title',
      'Hidden',
      'Status',
      'Brand username',
      'Brand name',
      'Billing name',
      'GSTIN',
      'Creator username',
      'Creator name',
      'Applications',
      'Budget',
      'Creator amount',
      'Advance',
      'Final',
      'ValueSkins fee',
      'GST',
      'Brand paid',
      'Razorpay fee',
      'Net',
      'Created',
      'Published',
      'Confirmed',
      'Fee paid',
      'Advance confirmed',
      'Completed',
      'Invoices',
    ],
    items.map((d) => [
      d.shortId,
      d.title,
      yesNo(d.hidden),
      DEAL_STATUS_LABEL[d.status],
      d.brand.username,
      d.brand.name,
      d.brand.billingName,
      d.brand.gstin,
      d.creator?.username ?? null,
      d.creator?.name ?? null,
      csvCount(d.applicationCount),
      csvMoney(d.budgetPaise),
      csvMoney(d.creatorAmountPaise),
      csvMoney(d.advancePaise),
      csvMoney(d.finalPaise),
      csvMoney(d.commissionBasePaise),
      csvMoney(d.commissionGstPaise),
      csvMoney(d.commissionTotalPaise),
      razorpayCell(d, d.razorpayFeePaise),
      razorpayCell(d, d.netPaise),
      day(d.createdAt),
      day(d.publishedAt),
      day(d.confirmedAt),
      day(d.commissionPaidAt),
      day(d.advancePaidAt),
      day(d.completedAt),
      d.invoices.map((i) => `${OWNER_INVOICE_LABEL[i.kind] ?? i.kind} ${i.number}`).join('; '),
    ]),
  );
}

/** The Month by month table: newest month first, as on screen. Hidden deals are never in it. */
export async function monthsCsv(
  range: OwnerDateRange | null,
  now: Date,
  razorpay: OwnerRazorpay,
  kind: OwnerKindFilter = 'ALL',
): Promise<string> {
  const { months } = await ownerSummary(range, now, razorpay, kind);
  const razorpayCell = (paise: number | null): CsvCell =>
    paise === null ? UNAVAILABLE_TEXT : csvMoney(paise);
  return toCsv(
    [
      'Month',
      'Deals with fee paid',
      'Total deal value',
      'Creators earned',
      'Revenue',
      'GST',
      'Razorpay fees',
      'Net',
    ],
    [...months]
      .reverse()
      .map((m) => [
        m.month,
        csvCount(m.paidDeals),
        csvMoney(m.totalDealValuePaise),
        csvMoney(m.creatorsEarnedPaise),
        csvMoney(m.revenuePaise),
        csvMoney(m.gstPaise),
        razorpayCell(m.razorpayFeesPaise),
        razorpayCell(m.netPaise),
      ]),
  );
}

/** The creators list. A UPI ID is never in it, only whether one is saved. */
export async function creatorsCsv(
  query: Omit<OwnerCreatorListQuery, 'cursor'>,
  now: Date,
  maxRows: number = OWNER_CSV_MAX_ROWS,
): Promise<string> {
  const items = await allRows(
    (cursor) => listOwnerCreators({ ...query, cursor }, now, EXPORT_PAGE),
    maxRows,
  );
  return toCsv(
    [
      'Username',
      'Name',
      'Email',
      'Email verified',
      'City',
      'Age',
      'Gender',
      'Followers',
      'Account type',
      'Joined',
      'Onboarding',
      'Last active',
      'UPI ID saved',
      'Applications sent',
      'Deals confirmed',
      'Deals completed',
      'Total earned',
      'Still owed',
    ],
    items.map((c) => [
      c.username,
      c.name,
      c.email,
      yesNo(c.emailVerified),
      c.city,
      csvCount(c.age),
      c.gender ? (OWNER_GENDER_LABEL[c.gender] ?? c.gender) : null,
      csvCount(c.followers),
      c.accountType ? (OWNER_ACCOUNT_TYPE_LABEL[c.accountType] ?? c.accountType) : null,
      day(c.joinedAt),
      onboarding(c.onboarded),
      day(c.lastActiveAt),
      yesNo(c.upiSaved),
      csvCount(c.applicationsSent),
      csvCount(c.dealsConfirmed),
      csvCount(c.dealsCompleted),
      csvMoney(c.totalEarnedPaise),
      csvMoney(c.amountOwedPaise),
    ]),
  );
}

/** The brands list. */
export async function brandsCsv(
  query: Omit<OwnerBrandListQuery, 'cursor'>,
  maxRows: number = OWNER_CSV_MAX_ROWS,
): Promise<string> {
  const items = await allRows(
    (cursor) => listOwnerBrands({ ...query, cursor }, EXPORT_PAGE),
    maxRows,
  );
  return toCsv(
    [
      'Username',
      'Name',
      'Email',
      'Email verified',
      'Billing name',
      'Billing state',
      'GSTIN',
      'Website',
      'Joined',
      'Onboarding',
      'Last active',
      'Deals posted',
      'Fee paid',
      'Completed',
      'Cancelled',
      'Total spend',
      'ValueSkins fees paid',
    ],
    items.map((b) => [
      b.username,
      b.name,
      b.email,
      yesNo(b.emailVerified),
      b.billingName,
      b.billingState,
      b.gstin,
      b.website,
      day(b.joinedAt),
      onboarding(b.onboarded),
      day(b.lastActiveAt),
      csvCount(b.dealsPosted),
      csvCount(b.dealsFeePaid),
      csvCount(b.dealsCompleted),
      csvCount(b.dealsCancelled),
      csvMoney(b.totalSpendPaise),
      csvMoney(b.feesPaidPaise),
    ]),
  );
}
