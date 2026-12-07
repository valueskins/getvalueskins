// The post-a-deal form keeps a copy on this device (DESIGN_HANDOFF: post a
// deal), every 30 seconds and on blur. localStorage can be missing or throw, so
// every access is guarded and the form works without it.

import type { DealKind, ProductDisposition } from '@valueskins/shared';

export interface DraftProductLine {
  name: string;
  /** Digits only. */
  quantity: string;
}

export interface DraftFields {
  /** Chosen when the deal is started; it never changes in the form. */
  kind: DealKind;
  title: string;
  description: string;
  /** Digits only, whole rupees. */
  budget: string;
  applicationDeadline: string | null;
  contentUploadDeadline: string | null;
  dealDeadline: string | null;
  // Barter (docs/BARTER_PLAN.md section 2). Numbers are digits only, as typed.
  money: string;
  products: DraftProductLine[];
  productValue: string;
  productDisposition: ProductDisposition | null;
  courierPartner: string;
  shipWithinDays: string;
  contentDueDays: string;
}

export function emptyFields(kind: DealKind): DraftFields {
  return {
    kind,
    title: '',
    description: '',
    budget: '',
    applicationDeadline: null,
    contentUploadDeadline: null,
    dealDeadline: null,
    money: '',
    products: [{ name: '', quantity: '1' }],
    productValue: '',
    productDisposition: null,
    courierPartner: '',
    shipWithinDays: '',
    contentDueDays: '',
  };
}

export interface StoredDraft {
  fields: DraftFields;
  savedAt: string;
}

export const AUTOSAVE_MS = 30_000;

/** A new deal keeps one copy per kind, so a barter copy is never offered to a paid form. */
function key(draftId: string | null, kind: DealKind): string {
  if (draftId) return `vs:deal-draft:${draftId}`;
  return kind === 'PAID' ? 'vs:deal-draft:new' : `vs:deal-draft:new:${kind}`;
}

export function readDraft(draftId: string | null, kind: DealKind): StoredDraft | null {
  try {
    const raw = window.localStorage.getItem(key(draftId, kind));
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredDraft;
    // A copy kept before barter deals has only the paid fields.
    return { ...stored, fields: { ...emptyFields(kind), ...stored.fields, kind } };
  } catch {
    return null;
  }
}

export function writeDraft(
  draftId: string | null,
  fields: DraftFields,
  now: Date,
): StoredDraft | null {
  const stored = { fields, savedAt: now.toISOString() };
  try {
    window.localStorage.setItem(key(draftId, fields.kind), JSON.stringify(stored));
    return stored;
  } catch {
    return null;
  }
}

export function clearDraft(draftId: string | null, kind: DealKind): void {
  try {
    window.localStorage.removeItem(key(draftId, kind));
  } catch {
    // Nothing to clear.
  }
}

export function sameFields(a: DraftFields, b: DraftFields): boolean {
  return (Object.keys(a) as Array<keyof DraftFields>).every(
    (k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null),
  );
}

/** "10000" as "10,000" (en-IN grouping, so 100000 is "1,00,000"). */
export function groupRupees(digits: string): string {
  if (!digits) return '';
  return Number(digits).toLocaleString('en-IN');
}
