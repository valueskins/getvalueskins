import {
  BARTER_NOT_OPEN,
  DEAL_KIND_LOCKED,
  FIELD_NOT_FOR_DEAL_KIND,
  rupeesToPaise,
  type DealCreateInput,
  type DealKind,
  type DealPublishIssue,
  type DealUpdateInput,
} from '@valueskins/shared';
import { and, eq } from 'drizzle-orm';
import type { AuthenticatedUser } from '../auth/types.js';
import type { ApiContext } from '../context.js';
import { db } from '../db/client.js';
import { isUniqueViolation } from '../db/pgErrors.js';
import { deals } from '../db/schema/index.js';
import { AppError } from '../errors/AppError.js';
import { barterOpenFor } from '../launch/access.js';
import { findDeal, loadOwnedDeal, notFound, parseId } from './access.js';
import { loadDealProducts, replaceProducts } from './products.js';
import { generateShortId } from './shortId.js';
import type { Deal } from './stateMachine.js';

const MAX_SHORT_ID_ATTEMPTS = 5;

type DraftInput = DealCreateInput | DealUpdateInput;
type DraftColumns = Partial<typeof deals.$inferInsert>;

/** The request fields that only some kinds of deal have (docs/BARTER_PLAN.md section 2), and which. */
const KINDS_BY_FIELD = {
  budgetRupees: ['PAID'],
  contentUploadDeadline: ['PAID', 'BARTER_LOCATION'],
  dealDeadline: ['PAID', 'BARTER_LOCATION'],
  moneyRupees: ['BARTER_LOCATION', 'BARTER_PRODUCTS'],
  products: ['BARTER_PRODUCTS'],
  productValueRupees: ['BARTER_PRODUCTS'],
  productDisposition: ['BARTER_PRODUCTS'],
  courierPartner: ['BARTER_PRODUCTS'],
  shipWithinDays: ['BARTER_PRODUCTS'],
  contentDueDays: ['BARTER_PRODUCTS'],
} as const satisfies Partial<Record<keyof DraftInput, readonly DealKind[]>>;

/** A value for a field the kind does not have is refused. Empty (null, [] or absent) is fine. */
function assertFieldsFitKind(kind: DealKind, input: DraftInput): void {
  const issues: DealPublishIssue[] = [];
  for (const [field, kinds] of Object.entries(KINDS_BY_FIELD)) {
    const value = input[field as keyof typeof KINDS_BY_FIELD];
    if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) {
      continue;
    }
    if (!(kinds as readonly DealKind[]).includes(kind)) {
      issues.push({ path: field, message: FIELD_NOT_FOR_DEAL_KIND });
    }
  }
  if (issues.length > 0) {
    throw new AppError('VALIDATION_ERROR', 400, FIELD_NOT_FOR_DEAL_KIND, issues);
  }
}

const paise = (rupees: number | null) => (rupees === null ? null : rupeesToPaise(rupees));

/**
 * Only the keys the client sent; `null` clears a column. A draft keeps its amounts in paise (SPEC 15).
 * The product lines are a table of their own and are not here.
 */
function toColumns(input: DraftInput): DraftColumns {
  const columns: DraftColumns = {};
  if (input.title !== undefined) columns.title = input.title;
  if (input.description !== undefined) columns.description = input.description;
  if (input.budgetRupees !== undefined) columns.budgetPaise = paise(input.budgetRupees);
  if (input.applicationDeadline !== undefined) {
    columns.applicationDeadline = input.applicationDeadline;
  }
  if (input.contentUploadDeadline !== undefined) {
    columns.contentUploadDeadline = input.contentUploadDeadline;
  }
  if (input.dealDeadline !== undefined) columns.dealDeadline = input.dealDeadline;
  // The money for the creator on a barter deal. Publish adds the fee and freezes the breakdown.
  if (input.moneyRupees !== undefined) columns.creatorAmountPaise = paise(input.moneyRupees);
  if (input.productValueRupees !== undefined) {
    columns.productValuePaise = paise(input.productValueRupees);
  }
  if (input.productDisposition !== undefined) {
    columns.productDisposition = input.productDisposition;
  }
  if (input.courierPartner !== undefined) columns.courierPartner = input.courierPartner;
  if (input.shipWithinDays !== undefined) columns.shipWithinDays = input.shipWithinDays;
  if (input.contentDueDays !== undefined) columns.contentDueDays = input.contentDueDays;
  return columns;
}

/** What a draft that becomes `kind` can no longer hold. */
function clearedFor(kind: DealKind): DraftColumns {
  const cleared: DraftColumns = {};
  if (kind !== 'PAID') cleared.budgetPaise = null;
  if (kind === 'BARTER_PRODUCTS') {
    cleared.contentUploadDeadline = null;
    cleared.dealDeadline = null;
  } else {
    cleared.productValuePaise = null;
    cleared.productDisposition = null;
    cleared.courierPartner = null;
    cleared.shipWithinDays = null;
    cleared.contentDueDays = null;
  }
  if (kind === 'PAID') cleared.creatorAmountPaise = null;
  return cleared;
}

function assertBarterOpen(ctx: ApiContext, user: AuthenticatedUser, kind: DealKind): void {
  if (kind !== 'PAID' && !barterOpenFor(ctx.env, user)) {
    throw new AppError('BARTER_NOT_OPEN', 403, BARTER_NOT_OPEN);
  }
}

function notDraft(): AppError {
  return new AppError('DEAL_NOT_DRAFT', 409, 'Only a draft can be edited or deleted');
}

/** Creating a draft is not a status transition: the row starts in DRAFT. The kind is chosen here. */
export async function createDraft(
  ctx: ApiContext,
  user: AuthenticatedUser,
  input: DealCreateInput,
): Promise<Deal> {
  const kind = input.kind ?? 'PAID';
  assertBarterOpen(ctx, user, kind);
  assertFieldsFitKind(kind, input);
  const columns = toColumns(input);

  for (let attempt = 0; attempt < MAX_SHORT_ID_ATTEMPTS; attempt++) {
    try {
      return await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(deals)
          .values({
            ...columns,
            kind,
            brandId: user.id,
            shortId: generateShortId(),
            status: 'DRAFT',
          })
          .returning();
        if (!row) throw new Error('deal insert returned no row');
        if (input.products) await replaceProducts(tx, row.id, input.products);
        return row;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new Error('could not generate a unique deal short id');
}

/**
 * Edits a draft under the row lock, so the product lines and the deal row change together and a publish
 * sees all of an edit or none of it. The kind can change only while the draft has no money and no
 * product lines; the fields the new kind does not have are cleared.
 */
export async function updateDraft(
  ctx: ApiContext,
  user: AuthenticatedUser,
  rawId: unknown,
  input: DealUpdateInput,
): Promise<Deal> {
  const owned = await loadOwnedDeal(rawId, user.id);
  if (owned.status !== 'DRAFT') throw notDraft();

  const updated = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(deals)
      .where(and(eq(deals.id, owned.id), eq(deals.brandId, user.id), eq(deals.status, 'DRAFT')))
      .for('update')
      .limit(1);
    if (!current) return null;

    const kind = input.kind ?? current.kind;
    assertBarterOpen(ctx, user, kind);
    assertFieldsFitKind(kind, input);

    let cleared: DraftColumns = {};
    if (kind !== current.kind) {
      const money = current.kind === 'PAID' ? current.budgetPaise : current.creatorAmountPaise;
      if (money !== null || (await loadDealProducts(current.id, tx)).length > 0) {
        throw new AppError('DEAL_KIND_LOCKED', 409, DEAL_KIND_LOCKED);
      }
      cleared = { ...clearedFor(kind), kind };
    }

    const columns = { ...toColumns(input), ...cleared };
    if (Object.keys(columns).length === 0 && input.products === undefined) return current;

    if (input.products !== undefined) {
      await replaceProducts(tx, current.id, input.products ?? []);
    }
    const [row] = await tx
      .update(deals)
      .set({ ...columns, updatedAt: new Date() })
      .where(and(eq(deals.id, current.id), eq(deals.status, 'DRAFT')))
      .returning();
    return row ?? null;
  });
  if (updated) return updated;

  // Published or deleted between the read and the write.
  throw (await findDeal(owned.id)) ? notDraft() : notFound();
}

export async function deleteDraft(brandId: string, rawId: unknown): Promise<void> {
  const id = parseId(rawId);
  const [row] = await db
    .delete(deals)
    .where(and(eq(deals.id, id), eq(deals.brandId, brandId), eq(deals.status, 'DRAFT')))
    .returning({ id: deals.id });
  if (row) return;

  const existing = await findDeal(id);
  if (!existing || existing.brandId !== brandId) throw notFound();
  throw notDraft();
}
