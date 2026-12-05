import type { z } from 'zod';
import type { Env } from '../env/index.js';
import { RazorpayApiError } from './errors.js';
import {
  razorpayErrorBodySchema,
  razorpayOrderSchema,
  razorpayPaymentSchema,
  razorpaySettlementListSchema,
} from './schemas.js';

const BASE_URL = 'https://api.razorpay.com';

/** SPEC 13: retry up to 3 times, with exponential backoff, for network errors and 5xx only. */
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 250;

export interface RazorpayClientOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /**
   * Gives up on an attempt after this many milliseconds, as a network error. Off by default: the
   * payment calls wait for Razorpay. The owner page sets it (SPEC 12a).
   */
  timeoutMs?: number;
}

export interface ListSettlementsQuery {
  /** Unix seconds: settlements made from this moment on. Left out, Razorpay applies no start. */
  from?: number;
  /** At most 100 (Razorpay's limit). */
  count: number;
}

export interface CreateOrderBody {
  amount: number;
  currency: 'INR';
  receipt: string;
  notes: Record<string, string>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Minimal Razorpay client (plain fetch, no SDK). Request and response
 * bodies are never logged. Responses are parsed through schemas that keep only
 * the fields we use.
 */
export function createRazorpayClient(
  env: Pick<Env, 'RAZORPAY_KEY_ID' | 'RAZORPAY_KEY_SECRET'>,
  options: RazorpayClientOptions = {},
) {
  const maxRetries = options.maxRetries ?? MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? BASE_DELAY_MS;
  const sleep = options.sleep ?? defaultSleep;
  const timeoutMs = options.timeoutMs;
  const authorization = `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`;

  async function request<S extends z.ZodTypeAny>(
    method: 'GET' | 'POST',
    path: string,
    schema: S,
    body?: unknown,
  ): Promise<z.infer<S>> {
    for (let attempt = 0; ; attempt++) {
      const canRetry = attempt < maxRetries;
      let response: Response;
      try {
        response = await fetch(`${BASE_URL}${path}`, {
          method,
          headers: {
            Authorization: authorization,
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          ...(timeoutMs === undefined ? {} : { signal: AbortSignal.timeout(timeoutMs) }),
        });
      } catch {
        if (canRetry) {
          await sleep(baseDelayMs * 2 ** attempt);
          continue;
        }
        throw new RazorpayApiError({ status: null, code: null, field: null, description: null });
      }

      if (response.status >= 500) {
        if (canRetry) {
          await sleep(baseDelayMs * 2 ** attempt);
          continue;
        }
        throw new RazorpayApiError({
          status: response.status,
          code: null,
          field: null,
          description: null,
        });
      }

      const json: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const parsed = razorpayErrorBodySchema.safeParse(json);
        const error = parsed.success ? parsed.data.error : undefined;
        throw new RazorpayApiError({
          status: response.status,
          code: error?.code ?? null,
          field: error?.field ?? null,
          description: error?.description ?? null,
        });
      }

      const result = schema.safeParse(json);
      if (!result.success) {
        throw new RazorpayApiError({
          status: response.status,
          code: 'UNEXPECTED_RESPONSE',
          field: null,
          description: null,
        });
      }
      return result.data;
    }
  }

  return {
    createOrder: (body: CreateOrderBody) =>
      request('POST', '/v1/orders', razorpayOrderSchema, body),

    fetchPayment: (paymentId: string) =>
      request('GET', `/v1/payments/${paymentId}`, razorpayPaymentSchema),

    /** Read only (SPEC 12a): Razorpay's transfers to the bank account. */
    listSettlements: (query: ListSettlementsQuery) =>
      request(
        'GET',
        `/v1/settlements?${query.from === undefined ? '' : `from=${query.from}&`}count=${query.count}`,
        razorpaySettlementListSchema,
      ),
  };
}

export type RazorpayClient = ReturnType<typeof createRazorpayClient>;
