import { OWNER_SETTLEMENTS_SHOWN, type OwnerSettlement } from '@valueskins/shared';
import type { Env } from '../env/index.js';
import { logger } from '../logging/logger.js';
import { createRazorpayClient, type RazorpayClientOptions } from '../razorpay/client.js';
import { RazorpayApiError } from '../razorpay/errors.js';

/** Razorpay answers are kept for 10 minutes (SPEC 12a). */
export const OWNER_RAZORPAY_CACHE_MS = 10 * 60 * 1000;
/** One attempt gives up after 5 seconds, and is tried once more, so an outage costs seconds. */
const OWNER_RAZORPAY_TIMEOUT_MS = 5_000;
const OWNER_RAZORPAY_RETRIES = 1;
/** Settlements from the last 60 days are asked for, 100 at most (Razorpay's limit). */
const SETTLEMENT_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;
const SETTLEMENT_COUNT = 100;
/** Missing payment fees are fetched at most this many at a time. */
const FEE_FETCH_CONCURRENCY = 5;

/** A Razorpay figure that could not be loaded: the page shows "Razorpay data could not be loaded". */
export const UNAVAILABLE = Symbol('razorpay-unavailable');
export type Maybe<T> = T | typeof UNAVAILABLE;

export interface OwnerRazorpayDeps {
  env: Pick<Env, 'RAZORPAY_KEY_ID' | 'RAZORPAY_KEY_SECRET'>;
  now: () => Date;
  clientOptions?: RazorpayClientOptions;
}

/**
 * Read-only Razorpay data for the owner page (SPEC 12a): a payment's fee when it was not saved at
 * capture, and the latest settlements. Successful answers are kept in memory for 10 minutes on the
 * injected clock; a failure is never kept, so the next load tries again. Nothing here creates,
 * changes or refunds anything in Razorpay, and no payload is logged.
 */
export function createOwnerRazorpay(deps: OwnerRazorpayDeps) {
  const configured = deps.env.RAZORPAY_KEY_ID !== '' && deps.env.RAZORPAY_KEY_SECRET !== '';
  const client = createRazorpayClient(deps.env, {
    maxRetries: OWNER_RAZORPAY_RETRIES,
    timeoutMs: OWNER_RAZORPAY_TIMEOUT_MS,
    ...deps.clientOptions,
  });
  const cache = new Map<string, { value: unknown; expiresAt: number }>();

  async function cached<T>(key: string, load: () => Promise<T>): Promise<Maybe<T>> {
    const nowMs = deps.now().getTime();
    const hit = cache.get(key);
    if (hit && hit.expiresAt > nowMs) return hit.value as T;
    if (!configured) return UNAVAILABLE;
    try {
      const value = await load();
      cache.set(key, { value, expiresAt: nowMs + OWNER_RAZORPAY_CACHE_MS });
      return value;
    } catch (error) {
      logger.warn(
        {
          what: key.split(':')[0],
          status: error instanceof RazorpayApiError ? error.status : null,
          code: error instanceof RazorpayApiError ? error.razorpayCode : null,
        },
        'owner page: Razorpay data could not be loaded',
      );
      return UNAVAILABLE;
    }
  }

  /** Razorpay's fee on one payment, including Razorpay's GST. Unavailable when Razorpay has none. */
  async function paymentFee(paymentId: string): Promise<Maybe<number>> {
    const fee = await cached(`payment:${paymentId}`, async () => {
      const payment = await client.fetchPayment(paymentId);
      return payment.fee ?? null;
    });
    return fee === null ? UNAVAILABLE : fee;
  }

  return {
    paymentFee,

    /**
     * Fees for many payments, at most 5 requests at a time. Unavailable as a whole when any one is,
     * so a total is never shown with a fee missing.
     */
    async paymentFees(paymentIds: string[]): Promise<Maybe<Map<string, number>>> {
      const fees = new Map<string, number>();
      let missing = false;
      for (let i = 0; i < paymentIds.length; i += FEE_FETCH_CONCURRENCY) {
        const batch = paymentIds.slice(i, i + FEE_FETCH_CONCURRENCY);
        const results = await Promise.all(batch.map((id) => paymentFee(id)));
        results.forEach((fee, j) => {
          if (fee === UNAVAILABLE) missing = true;
          else fees.set(batch[j]!, fee);
        });
        if (missing) return UNAVAILABLE;
      }
      return fees;
    },

    /** The latest settlements, newest first: Razorpay does not document its order, so we sort. */
    async latestSettlements(): Promise<Maybe<OwnerSettlement[]>> {
      return cached('settlements', async () => {
        const from = Math.floor((deps.now().getTime() - SETTLEMENT_WINDOW_MS) / 1000);
        const list = await client.listSettlements({ from, count: SETTLEMENT_COUNT });
        return [...list.items]
          .sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? 1 : -1))
          .slice(0, OWNER_SETTLEMENTS_SHOWN)
          .map((s): OwnerSettlement => ({
            id: s.id,
            amountPaise: s.amount,
            feesPaise: s.fees ?? 0,
            taxPaise: s.tax ?? 0,
            status: s.status,
            utr: s.utr ? s.utr : null,
            createdAt: new Date(s.created_at * 1000).toISOString(),
          }));
      });
    },
  };
}

export type OwnerRazorpay = ReturnType<typeof createOwnerRazorpay>;
