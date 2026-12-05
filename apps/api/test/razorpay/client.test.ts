import { delay, http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRazorpayClient } from '../../src/razorpay/client.js';
import { RazorpayApiError } from '../../src/razorpay/errors.js';

const RAZORPAY = 'https://api.razorpay.com';
const server = setupServer();
const keys = { RAZORPAY_KEY_ID: 'rzp_test_0000000000000', RAZORPAY_KEY_SECRET: 'test-secret' };

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('the Razorpay client, read-only calls for the owner page', () => {
  it('lists settlements and keeps only the fields the owner page uses', async () => {
    let sent: URL | null = null;
    server.use(
      mswHttp.get(`${RAZORPAY}/v1/settlements`, ({ request }) => {
        sent = new URL(request.url);
        return HttpResponse.json({
          entity: 'collection',
          count: 1,
          items: [
            {
              id: 'setl_TEST0001',
              entity: 'settlement',
              amount: 500_000,
              status: 'processed',
              fees: 0,
              tax: 0,
              utr: 'UTRTEST1',
              created_at: 1_790_000_000,
              account_number: '000000000000',
            },
          ],
        });
      }),
    );
    const client = createRazorpayClient(keys);
    const list = await client.listSettlements({ from: 1_780_000_000, count: 100 });
    expect(list.items).toEqual([
      {
        id: 'setl_TEST0001',
        amount: 500_000,
        status: 'processed',
        fees: 0,
        tax: 0,
        utr: 'UTRTEST1',
        created_at: 1_790_000_000,
      },
    ]);
    expect(sent!.searchParams.get('from')).toBe('1780000000');
    expect(sent!.searchParams.get('count')).toBe('100');
  });

  it('gives up on a slow answer when a timeout is set, as a network error', async () => {
    let calls = 0;
    server.use(
      mswHttp.get(`${RAZORPAY}/v1/settlements`, async () => {
        calls += 1;
        await delay(500);
        return HttpResponse.json({ entity: 'collection', count: 0, items: [] });
      }),
    );
    const client = createRazorpayClient(keys, {
      timeoutMs: 50,
      maxRetries: 1,
      sleep: async () => {},
    });
    const error = await client.listSettlements({ from: 0, count: 10 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RazorpayApiError);
    expect((error as RazorpayApiError).status).toBeNull();
    expect(calls).toBe(2);
  });
});
