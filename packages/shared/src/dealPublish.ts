import {
  CONTENT_DUE_DAYS_MAX,
  CONTENT_DUE_DAYS_MIN,
  COURIER_NAME_MAX,
  COURIER_NAME_MIN,
  MAX_PRODUCT_LINES,
  MIN_BARTER_MONEY_PAISE,
  MIN_BUDGET_PAISE,
  MIN_PRODUCT_LINES,
  MIN_PRODUCT_VALUE_PAISE,
  PRODUCT_NAME_MAX,
  PRODUCT_NAME_MIN,
  PRODUCT_QUANTITY_MAX,
  PRODUCT_QUANTITY_MIN,
  SHIP_WITHIN_DAYS_MAX,
  SHIP_WITHIN_DAYS_MIN,
} from './config.js';
import { GUIDE_NOT_TICKED_MESSAGE } from './copy.js';
import { endOfDayIST, isValidCalendarDateString } from './dealStateMachine.js';
import type { DealKind, ProductDisposition } from './enums.js';
import { formatInr } from './money.js';

export interface DealPublishProductLine {
  name: string;
  quantity: number;
}

/**
 * The fields of a draft that publishing needs, as stored (budget in paise). The barter fields are
 * optional so callers that only know paid deals keep working: a missing `kind` is a paid deal
 * (docs/BARTER_PLAN.md section 1), and a missing `guideAccepted` is not checked.
 */
export interface DealPublishFields {
  title: string | null;
  description: string | null;
  budgetPaise: number | null;
  applicationDeadline: string | null;
  contentUploadDeadline: string | null;
  dealDeadline: string | null;
  kind?: DealKind;
  /** Barter: the optional money for the creator, in paise. Null or 0 means none. */
  moneyPaise?: number | null;
  /** Products deal: what is sent. */
  products?: readonly DealPublishProductLine[] | null;
  /** Products deal: the total retail price, in paise. Information only. */
  productValuePaise?: number | null;
  productDisposition?: ProductDisposition | null;
  courierPartner?: string | null;
  shipWithinDays?: number | null;
  contentDueDays?: number | null;
  /**
   * Whether the brand ticked "I have read the Guide for brands" (the time of the tick is stored on the
   * deal). Every deal needs it, paid and barter (docs/BARTER_PLAN.md section 2). The tick is refused
   * when this is `false`; it is not checked while it is missing, until the API passes it.
   */
  guideAccepted?: boolean;
}

export interface DealPublishIssue {
  /** The request-body field name, matching the draft form. */
  path: string;
  message: string;
}

type DeadlineField = 'applicationDeadline' | 'contentUploadDeadline' | 'dealDeadline';

/** The names the form shows for the three deadlines, so an error names the field the user sees. */
const DEADLINE_LABELS = {
  applicationDeadline: 'Apply by',
  contentUploadDeadline: 'Content due',
  dealDeadline: 'Deal ends',
} as const;

const ALL_DEADLINES: readonly DeadlineField[] = [
  'applicationDeadline',
  'contentUploadDeadline',
  'dealDeadline',
];

function checkDeadlines(
  deal: DealPublishFields,
  now: Date,
  fields: readonly DeadlineField[],
  issues: DealPublishIssue[],
): void {
  const valid: Partial<Record<DeadlineField, string>> = {};
  for (const field of fields) {
    const value = deal[field];
    if (value === null) {
      issues.push({ path: field, message: `Add a date for "${DEADLINE_LABELS[field]}"` });
    } else if (!isValidCalendarDateString(value)) {
      issues.push({ path: field, message: `"${DEADLINE_LABELS[field]}" is not a valid date` });
    } else if (endOfDayIST(value).getTime() <= now.getTime()) {
      issues.push({ path: field, message: `"${DEADLINE_LABELS[field]}" must be in the future` });
    } else {
      valid[field] = value;
    }
  }

  // ISO calendar dates compare correctly as strings.
  const { applicationDeadline: apply, contentUploadDeadline: upload, dealDeadline: end } = valid;
  if (apply !== undefined && upload !== undefined && apply >= upload) {
    issues.push({
      path: 'contentUploadDeadline',
      message: '"Content due" must be after "Apply by"',
    });
  }
  if (upload !== undefined && end !== undefined && upload > end) {
    issues.push({
      path: 'dealDeadline',
      message: '"Deal ends" must be on or after "Content due"',
    });
  }
}

function isWholeRupees(paise: number): boolean {
  return Number.isSafeInteger(paise) && paise % 100 === 0;
}

/** The optional money for the creator on a barter deal (docs/BARTER_PLAN.md section 1). */
function checkBarterMoney(deal: DealPublishFields, issues: DealPublishIssue[]): void {
  const money = deal.moneyPaise;
  if (money === null || money === undefined || money === 0) return;
  if (!isWholeRupees(money)) {
    issues.push({
      path: 'moneyRupees',
      message: 'The money for the creator must be in whole rupees',
    });
  } else if (money < MIN_BARTER_MONEY_PAISE) {
    issues.push({
      path: 'moneyRupees',
      message: `The money for the creator must be at least ${formatInr(MIN_BARTER_MONEY_PAISE)}`,
    });
  }
}

function isWholeNumberInRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

/** The fields only a products deal has (docs/BARTER_PLAN.md section 2). */
function checkProducts(deal: DealPublishFields, issues: DealPublishIssue[]): void {
  const products = deal.products ?? [];
  if (products.length < MIN_PRODUCT_LINES) {
    issues.push({ path: 'products', message: `Add at least ${MIN_PRODUCT_LINES} product` });
  } else if (products.length > MAX_PRODUCT_LINES) {
    issues.push({ path: 'products', message: `Add at most ${MAX_PRODUCT_LINES} products` });
  }
  products.forEach((line, index) => {
    const label = `Product ${index + 1}`;
    const nameLength = line.name.trim().length;
    if (nameLength < PRODUCT_NAME_MIN || nameLength > PRODUCT_NAME_MAX) {
      issues.push({
        path: `products.${index}.name`,
        message: `${label}: the name must be ${PRODUCT_NAME_MIN} to ${PRODUCT_NAME_MAX} characters`,
      });
    }
    if (!isWholeNumberInRange(line.quantity, PRODUCT_QUANTITY_MIN, PRODUCT_QUANTITY_MAX)) {
      issues.push({
        path: `products.${index}.quantity`,
        message: `${label}: the quantity must be a whole number from ${PRODUCT_QUANTITY_MIN} to ${PRODUCT_QUANTITY_MAX}`,
      });
    }
  });

  const value = deal.productValuePaise;
  if (value === null || value === undefined) {
    issues.push({
      path: 'productValueRupees',
      message: 'Add the total retail price of the products',
    });
  } else if (!isWholeRupees(value)) {
    issues.push({
      path: 'productValueRupees',
      message: 'The total retail price must be in whole rupees',
    });
  } else if (value < MIN_PRODUCT_VALUE_PAISE) {
    issues.push({
      path: 'productValueRupees',
      message: `The total retail price must be at least ${formatInr(MIN_PRODUCT_VALUE_PAISE)}`,
    });
  }

  if (deal.productDisposition === null || deal.productDisposition === undefined) {
    issues.push({
      path: 'productDisposition',
      message: 'Choose whether the creator keeps or returns the products',
    });
  }

  const courier = deal.courierPartner?.trim() ?? '';
  if (courier === '') {
    issues.push({ path: 'courierPartner', message: 'Add the courier partner' });
  } else if (courier.length < COURIER_NAME_MIN || courier.length > COURIER_NAME_MAX) {
    issues.push({
      path: 'courierPartner',
      message: `The courier partner must be ${COURIER_NAME_MIN} to ${COURIER_NAME_MAX} characters`,
    });
  }

  if (deal.shipWithinDays === null || deal.shipWithinDays === undefined) {
    issues.push({ path: 'shipWithinDays', message: 'Add the number of days for "Ship within"' });
  } else if (
    !isWholeNumberInRange(deal.shipWithinDays, SHIP_WITHIN_DAYS_MIN, SHIP_WITHIN_DAYS_MAX)
  ) {
    issues.push({
      path: 'shipWithinDays',
      message: `"Ship within" must be ${SHIP_WITHIN_DAYS_MIN} to ${SHIP_WITHIN_DAYS_MAX} days`,
    });
  }

  if (deal.contentDueDays === null || deal.contentDueDays === undefined) {
    issues.push({ path: 'contentDueDays', message: 'Add the number of days for "Content due"' });
  } else if (
    !isWholeNumberInRange(deal.contentDueDays, CONTENT_DUE_DAYS_MIN, CONTENT_DUE_DAYS_MAX)
  ) {
    issues.push({
      path: 'contentDueDays',
      message: `"Content due" must be ${CONTENT_DUE_DAYS_MIN} to ${CONTENT_DUE_DAYS_MAX} days after the products are received`,
    });
  }
}

/**
 * SPEC 5.4 and 5.5: everything a deal needs before it can go OPEN. Returns every
 * problem, empty when the draft can be published. A deadline is the end of that
 * calendar day in IST, so "in the future" means that instant is after `now` and
 * today's date is still allowed. Order: application < content upload <= deal.
 * `minBudgetPaise` defaults to the shared minimum; the web passes the one `/api/config` returns.
 *
 * The rules depend on the deal's kind (docs/BARTER_PLAN.md section 2), `PAID` when it is missing:
 * - `PAID`: a title, a description, a budget of at least the minimum, and the three deadlines.
 * - `BARTER_LOCATION`: a title, a description, optional money and the three deadlines. No budget.
 * - `BARTER_PRODUCTS`: a title, a description, optional money, the products, their total retail
 *   price, keep or return, the courier partner, "Ship within", "Content due" in days, and only the
 *   application deadline. Fields that belong to another kind are ignored.
 * Every deal needs the guide tick when `guideAccepted` is given.
 */
export function validateDealForPublish(
  deal: DealPublishFields,
  now: Date,
  minBudgetPaise: number = MIN_BUDGET_PAISE,
): DealPublishIssue[] {
  const issues: DealPublishIssue[] = [];
  const kind: DealKind = deal.kind ?? 'PAID';

  if (!deal.title || deal.title.trim() === '') {
    issues.push({ path: 'title', message: 'Add a title' });
  }
  if (!deal.description || deal.description.trim() === '') {
    issues.push({ path: 'description', message: 'Add a description' });
  }

  if (kind === 'PAID') {
    if (deal.budgetPaise === null) {
      issues.push({ path: 'budgetRupees', message: 'Add a budget' });
    } else if (!Number.isSafeInteger(deal.budgetPaise) || deal.budgetPaise % 100 !== 0) {
      issues.push({ path: 'budgetRupees', message: 'The budget must be in whole rupees' });
    } else if (deal.budgetPaise < minBudgetPaise) {
      issues.push({
        path: 'budgetRupees',
        message: `The budget must be at least ${formatInr(minBudgetPaise)}`,
      });
    }
    checkDeadlines(deal, now, ALL_DEADLINES, issues);
  } else if (kind === 'BARTER_LOCATION') {
    checkBarterMoney(deal, issues);
    checkDeadlines(deal, now, ALL_DEADLINES, issues);
  } else {
    checkBarterMoney(deal, issues);
    checkProducts(deal, issues);
    checkDeadlines(deal, now, ['applicationDeadline'], issues);
  }

  if (deal.guideAccepted === false) {
    issues.push({ path: 'guideAccepted', message: GUIDE_NOT_TICKED_MESSAGE });
  }

  return issues;
}
