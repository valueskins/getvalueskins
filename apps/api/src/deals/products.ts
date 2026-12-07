import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { dealProducts } from '../db/schema/index.js';
import type { Tx } from './stateMachine.js';

export interface ProductLine {
  name: string;
  quantity: number;
}

/**
 * The product lines of each deal, in the order the brand typed them. One query for a whole page.
 * A deal with none (every paid and location deal) is missing from the map.
 */
export async function loadProducts(
  dealIds: string[],
  executor: typeof db | Tx = db,
): Promise<Map<string, ProductLine[]>> {
  const lines = new Map<string, ProductLine[]>();
  if (dealIds.length === 0) return lines;
  const rows = await executor
    .select({
      dealId: dealProducts.dealId,
      name: dealProducts.name,
      quantity: dealProducts.quantity,
    })
    .from(dealProducts)
    .where(inArray(dealProducts.dealId, dealIds))
    .orderBy(asc(dealProducts.dealId), asc(dealProducts.position));
  for (const { dealId, name, quantity } of rows) {
    const list = lines.get(dealId) ?? [];
    list.push({ name, quantity });
    lines.set(dealId, list);
  }
  return lines;
}

export async function loadDealProducts(
  dealId: string,
  executor: typeof db | Tx = db,
): Promise<ProductLine[]> {
  return (await loadProducts([dealId], executor)).get(dealId) ?? [];
}

/** Replaces a draft's product lines as a whole. The caller holds the deal row's lock. */
export async function replaceProducts(
  tx: Tx,
  dealId: string,
  lines: readonly ProductLine[],
): Promise<void> {
  await tx.delete(dealProducts).where(eq(dealProducts.dealId, dealId));
  if (lines.length === 0) return;
  await tx
    .insert(dealProducts)
    .values(lines.map(({ name, quantity }, position) => ({ dealId, position, name, quantity })));
}
