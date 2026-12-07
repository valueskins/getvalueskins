import {
  ADDRESS_CANNOT_BE_SAVED,
  ADDRESS_LOCKED_BY_SHIPMENT,
  ADDRESS_NOT_ALLOWED_NOW,
  ADDRESS_NOT_NEEDED,
  addCalendarDays,
  formatIstDate,
  maskShippingAddress,
  todayIST,
  type ShippingAddressInput,
  type ShippingAddressResponse,
} from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import type { AuthenticatedUser } from '../auth/types.js';
import type { ApiContext } from '../context.js';
import { db } from '../db/client.js';
import { dealShippingAddresses, deals } from '../db/schema/index.js';
import { loadConfirmedCreatorDeal, loadParticipantDeal, notFound } from '../deals/access.js';
import { setShipByDate } from '../deals/stateMachine.js';
import { emailOf } from '../email/recipients.js';
import { send } from '../email/send.js';
import { AppError } from '../errors/AppError.js';
import { logger } from '../logging/logger.js';
import { captureError } from '../observability/sentry.js';
import { emitDealChanged } from '../realtime/events.js';
import { encryptAddressField, shippingKey } from './encryption.js';
import { hasShipment } from './shipments.js';
import { shippingAddressFor } from './view.js';

/**
 * PUT /deals/:id/shipping-address: the deal's confirmed creator gives or replaces the address while
 * the fee is paid and nothing is shipped. The first save fixes the ship-by date; a replacement does
 * not move it. The brand is told once, with no address in the email.
 */
export async function saveShippingAddress(
  ctx: ApiContext,
  creator: AuthenticatedUser,
  rawDealId: unknown,
  input: ShippingAddressInput,
): Promise<ShippingAddressResponse> {
  const { id } = await loadConfirmedCreatorDeal(rawDealId, creator.id);
  const now = ctx.now();

  const { deal, shipByDate, first } = await db.transaction(async (tx) => {
    // Locked so a cancel cannot slip in between the check and the write.
    const [locked] = await tx.select().from(deals).where(eq(deals.id, id)).for('no key update');
    if (!locked) throw notFound();
    if (locked.kind !== 'BARTER_PRODUCTS') {
      throw new AppError('ADDRESS_NOT_NEEDED', 409, ADDRESS_NOT_NEEDED);
    }
    if (locked.status !== 'COMMISSION_PAID') {
      throw new AppError('ADDRESS_NOT_ALLOWED_NOW', 409, ADDRESS_NOT_ALLOWED_NOW);
    }
    if (await hasShipment(tx, id)) {
      throw new AppError('ADDRESS_LOCKED_BY_SHIPMENT', 409, ADDRESS_LOCKED_BY_SHIPMENT);
    }
    const key = shippingKey(ctx.env);
    if (!key) throw new AppError('ADDRESS_CANNOT_BE_SAVED', 503, ADDRESS_CANNOT_BE_SAVED);

    const values = {
      recipientNameEncrypted: encryptAddressField(input.recipientName, key),
      addressLine1Encrypted: encryptAddressField(input.addressLine1, key),
      addressLine2Encrypted:
        input.addressLine2 === undefined ? null : encryptAddressField(input.addressLine2, key),
      pinCodeEncrypted: encryptAddressField(input.pinCode, key),
      mobileEncrypted: encryptAddressField(input.mobile, key),
      city: input.city,
      state: input.state,
      consentAt: now,
      deletedAt: null,
    };
    const [existing] = await tx
      .select({ id: dealShippingAddresses.id })
      .from(dealShippingAddresses)
      .where(eq(dealShippingAddresses.dealId, id))
      .limit(1);
    if (existing) {
      await tx
        .update(dealShippingAddresses)
        .set({ ...values, replacedAt: now })
        .where(eq(dealShippingAddresses.id, existing.id));
      return { deal: locked, shipByDate: locked.shipByDate, first: false };
    }

    if (locked.shipWithinDays === null) throw new Error(`products deal ${id} has no ship days`);
    const by = addCalendarDays(todayIST(now), locked.shipWithinDays);
    await tx.insert(dealShippingAddresses).values({ ...values, dealId: id, enteredAt: now });
    await setShipByDate(tx, id, by);
    return { deal: locked, shipByDate: by, first: true };
  });

  emitDealChanged(deal);
  if (first && shipByDate) await tellBrand(ctx, deal, shipByDate);

  return {
    entered: true,
    masked: maskShippingAddress(input),
    address: null,
  };
}

/** Email 23. A failed email never fails the save, and only ids are logged. */
async function tellBrand(
  ctx: ApiContext,
  deal: typeof deals.$inferSelect,
  shipByDate: string,
): Promise<void> {
  try {
    const to = await emailOf(deal.brandId);
    if (!to) return;
    await send(
      'SHIPPING_ADDRESS_ADDED',
      to,
      {
        dealShortId: deal.shortId,
        dealTitle: deal.title ?? '',
        shipBy: formatIstDate(new Date(`${shipByDate}T12:00:00Z`)),
      },
      ctx.env,
      { dealId: deal.id, userId: deal.brandId },
    );
  } catch (error) {
    logger.error(
      { dealId: deal.id, error: error instanceof Error ? error.message : 'unknown' },
      'shipping address email failed',
    );
    captureError(error, 'shipping address email');
  }
}

/** GET /deals/:id/shipping-address: the brand, the confirmed creator and admins; 404 for anyone else. */
export async function readShippingAddress(
  ctx: ApiContext,
  viewer: AuthenticatedUser,
  rawDealId: unknown,
): Promise<ShippingAddressResponse> {
  const deal = await loadParticipantDeal(rawDealId, viewer);
  if (deal.kind !== 'BARTER_PRODUCTS') throw notFound();
  return shippingAddressFor(ctx.env, deal, viewer.id);
}
