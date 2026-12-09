import type { OwnerKindFilter } from '@valueskins/shared';
import { eq, type SQL } from 'drizzle-orm';
import { deals } from '../db/schema/index.js';

/**
 * The deal type filter of the owner page (SPEC 12a) as a condition on `deals`, or nothing for
 * `ALL`. Every owner query that reads deals adds it beside `notHiddenFromOwner`.
 */
export function kindCondition(kind: OwnerKindFilter): SQL | undefined {
  return kind === 'ALL' ? undefined : eq(deals.kind, kind);
}
