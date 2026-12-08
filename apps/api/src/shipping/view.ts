import {
  maskShippingAddress,
  type DealShippingAddress,
  type ShippingAddressResponse,
} from '@valueskins/shared';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { dealShippingAddresses } from '../db/schema/index.js';
import type { Deal, Tx } from '../deals/stateMachine.js';
import { logger } from '../logging/logger.js';
import { captureError } from '../observability/sentry.js';
import { decryptAddressField, shippingKey, type ShippingKeyEnv } from './encryption.js';

type AddressRow = typeof dealShippingAddresses.$inferSelect;

async function findAddress(dealId: string): Promise<AddressRow | null> {
  const [row] = await db
    .select()
    .from(dealShippingAddresses)
    .where(eq(dealShippingAddresses.dealId, dealId))
    .limit(1);
  return row ?? null;
}

/** Whether the deal has an address that was not deleted: what a shipment can be sent to. */
export async function hasSavedAddress(tx: Tx, dealId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: dealShippingAddresses.id })
    .from(dealShippingAddresses)
    .where(and(eq(dealShippingAddresses.dealId, dealId), isNull(dealShippingAddresses.deletedAt)))
    .limit(1);
  return row !== undefined;
}

/** The recipient name, or '' when it is deleted or cannot be read, which masks as dots. */
function recipientName(env: ShippingKeyEnv, row: AddressRow): string {
  const key = shippingKey(env);
  if (!key || row.recipientNameEncrypted === null) return '';
  try {
    return decryptAddressField(row.recipientNameEncrypted, key);
  } catch (error) {
    // A changed key must not break the deal page.
    logger.error({ dealId: row.dealId }, 'a stored shipping address cannot be decrypted');
    captureError(error, 'shipping address decrypt');
    return '';
  }
}

function toSummary(env: ShippingKeyEnv, row: AddressRow | null): DealShippingAddress {
  if (!row) return { entered: false, masked: null };
  return {
    entered: true,
    masked: maskShippingAddress({
      recipientName: recipientName(env, row),
      city: row.city,
      state: row.state,
    }),
  };
}

/**
 * Where a deal's products went: the city and state only, for the deal record. Only the plain columns
 * are read, so nothing is decrypted (BARTER_PLAN section 8).
 */
export async function shippingPlace(
  dealId: string,
): Promise<{ city: string; state: string } | null> {
  const [row] = await db
    .select({ city: dealShippingAddresses.city, state: dealShippingAddresses.state })
    .from(dealShippingAddresses)
    .where(eq(dealShippingAddresses.dealId, dealId))
    .limit(1);
  return row ?? null;
}

/** The masked form for a products deal, null for any other kind. */
export async function shippingSummary(
  env: ShippingKeyEnv,
  deal: Pick<Deal, 'id' | 'kind'>,
): Promise<DealShippingAddress | null> {
  if (deal.kind !== 'BARTER_PRODUCTS') return null;
  return toSummary(env, await findAddress(deal.id));
}

/** The full address, only for a caller already known to be the deal's brand. */
function fullAddress(env: ShippingKeyEnv, row: AddressRow): ShippingAddressResponse['address'] {
  const key = shippingKey(env);
  const { recipientNameEncrypted, addressLine1Encrypted, pinCodeEncrypted, mobileEncrypted } = row;
  if (
    !key ||
    recipientNameEncrypted === null ||
    addressLine1Encrypted === null ||
    pinCodeEncrypted === null ||
    mobileEncrypted === null
  ) {
    return null;
  }
  return {
    recipientName: decryptAddressField(recipientNameEncrypted, key),
    addressLine1: decryptAddressField(addressLine1Encrypted, key),
    addressLine2:
      row.addressLine2Encrypted === null
        ? null
        : decryptAddressField(row.addressLine2Encrypted, key),
    city: row.city,
    state: row.state,
    pinCode: decryptAddressField(pinCodeEncrypted, key),
    mobile: decryptAddressField(mobileEncrypted, key),
  };
}

/**
 * GET /deals/:id/shipping-address for someone already allowed to see the deal. Only the deal's brand
 * gets the full address, and only while the deal is neither completed nor cancelled.
 */
export async function shippingAddressFor(
  env: ShippingKeyEnv,
  deal: Pick<Deal, 'id' | 'brandId' | 'status'>,
  viewerId: string,
): Promise<ShippingAddressResponse> {
  const row = await findAddress(deal.id);
  const full =
    row !== null &&
    deal.brandId === viewerId &&
    deal.status !== 'COMPLETED' &&
    deal.status !== 'CANCELLED';
  return { ...toSummary(env, row), address: full ? fullAddress(env, row) : null };
}

/** Which of these deals have an address, in one query (GET /deals/mine). */
export async function dealsWithAddress(dealIds: string[]): Promise<Set<string>> {
  if (dealIds.length === 0) return new Set();
  const rows = await db
    .select({ dealId: dealShippingAddresses.dealId })
    .from(dealShippingAddresses)
    .where(inArray(dealShippingAddresses.dealId, dealIds));
  return new Set(rows.map((r) => r.dealId));
}
