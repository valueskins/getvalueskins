import { OWNER_LOGIN_CODE_SENT } from '@valueskins/shared';
import type { Express } from 'express';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const lines: string[] = [];

// Capture everything the API logs, with the real redaction rules.
vi.mock('../../src/logging/logger.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/logging/logger.js')>();
  return {
    ...actual,
    logger: actual.buildLogger({ write: (line: string) => void lines.push(line) }),
  };
});

import { createApp } from '../../src/app.js';
import { db } from '../../src/db/client.js';
import { emailLog, ownerLoginCodes, ownerSessions } from '../../src/db/schema/index.js';
import { ownerCookieName } from '../../src/owner/ownerAuth.js';
import { adminUser } from '../admin/helpers.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { emailUser, instagramUser } from '../helpers/auth.js';
import { NOW, http } from '../helpers/deals.js';
import { buildTestEnv } from '../testEnv.js';

const OWNER = 'owner@example.test';
const SUBJECT = 'Your ValueSkins owner login code';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const server = setupServer();
const env = buildTestEnv({ OWNER_EMAIL: OWNER });
let clock: Date;
let app: Express;

beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'bypass' });
  await resetDb();
});
beforeEach(async () => {
  await truncateAll();
  lines.length = 0;
  clock = NOW;
  app = createApp(env, { now: () => clock });
});
afterEach(() => server.resetHandlers());
afterAll(async () => {
  server.close();
  await closeDb();
});

/** The owner codes printed by the console transport, oldest first. */
function printedCodes(): string[] {
  return lines
    .map((line) => (JSON.parse(line) as { msg?: string }).msg ?? '')
    .filter((msg) => msg.includes(`subject=${SUBJECT}`))
    .map((msg) => /owner login code is (\d{6})/.exec(msg)?.[1] ?? '');
}

/** The code is made and sent after the response, so wait for the n-th one to be printed. */
async function waitForCode(n: number): Promise<string> {
  await vi.waitFor(() => expect(printedCodes()).toHaveLength(n), { timeout: 5000 });
  return printedCodes()[n - 1]!;
}

/** Gives a background send that should not happen the time to show itself if it did. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

function askCode(email: string, on: Express = app) {
  return http(on).send('post', '/api/owner/login/code', undefined, { email });
}

function verify(code: string, email = OWNER, on: Express = app) {
  return http(on).send('post', '/api/owner/login/verify', undefined, { email, code });
}

function ownerCookieFrom(res: { headers: Record<string, unknown> }): string {
  const cookies = (res.headers['set-cookie'] as string[] | undefined) ?? [];
  const name = ownerCookieName(env);
  const found = cookies.find((c) => c.startsWith(`${name}=`));
  if (!found) throw new Error('no owner cookie set');
  return found.split(';')[0]!;
}

async function loginAsOwner(on: Express = app): Promise<string> {
  const before = printedCodes().length;
  await askCode(OWNER, on);
  const code = await waitForCode(before + 1);
  const res = await verify(code, OWNER, on);
  expect(res.status).toBe(200);
  return ownerCookieFrom(res);
}

const me = (cookie?: string, on: Express = app) => http(on).get('/api/owner/me', cookie);

describe('asking for a code', () => {
  it('emails a code to the owner, stores only its hash, and keeps the code out of email_log', async () => {
    const res = await askCode(OWNER);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, message: OWNER_LOGIN_CODE_SENT });

    const code = await waitForCode(1);
    const rows = await db.select().from(ownerLoginCodes);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(code);
    expect(JSON.stringify(rows)).not.toContain(OWNER);

    await vi.waitFor(async () => {
      const [log] = await db.select().from(emailLog);
      expect(log?.status).toBe('SENT');
    });
    const [log] = await db.select().from(emailLog);
    expect(log!.template).toBe('OWNER_LOGIN_CODE');
    expect(log!.subject).toBe(SUBJECT);
    expect(log!.bodyText).toContain('******');
    expect(log!.bodyText).toContain('valid for 10 minutes');
    expect(log!.bodyText).toContain('If you did not ask for this, ignore this email.');
    expect(log!.bodyText).not.toContain(code);
  });

  it('gives another address the same answer, and sends and stores nothing', async () => {
    const owner = await askCode(OWNER);
    await waitForCode(1);
    await truncateAll();
    lines.length = 0;

    const other = await askCode('someone@example.test');
    await settle();

    expect(other.status).toBe(owner.status);
    expect(other.body).toEqual(owner.body);
    expect(await db.select().from(ownerLoginCodes)).toHaveLength(0);
    expect(await db.select().from(emailLog)).toHaveLength(0);
    expect(printedCodes()).toHaveLength(0);
  });

  it('matches the address after trimming spaces and lowercasing', async () => {
    const capitals = createApp(buildTestEnv({ OWNER_EMAIL: ' Owner@Example.TEST ' }), {
      now: () => clock,
    });
    await askCode('  OWNER@example.test ', capitals);
    const code = await waitForCode(1);
    expect((await verify(code, 'Owner@Example.Test', capitals)).status).toBe(200);
  });

  it('refuses a 6th code within an hour quietly: same answer, nothing stored, nothing sent', async () => {
    for (let n = 1; n <= 5; n += 1) {
      await askCode(OWNER);
      await waitForCode(n);
    }

    const sixth = await askCode(OWNER);
    await settle();

    expect(sixth.status).toBe(200);
    expect(sixth.body).toEqual({ ok: true, message: OWNER_LOGIN_CODE_SENT });
    expect(await db.select().from(ownerLoginCodes)).toHaveLength(5);
    expect(printedCodes()).toHaveLength(5);
    expect(await db.select().from(emailLog)).toHaveLength(5);

    clock = new Date(NOW.getTime() + HOUR + 1000);
    await askCode(OWNER);
    const code = await waitForCode(6);
    expect((await verify(code)).status).toBe(200);
  });

  it('never makes more than 5 codes an hour, even for requests in parallel', async () => {
    await Promise.all(Array.from({ length: 8 }, () => askCode(OWNER)));
    await waitForCode(5);
    await settle();
    expect(printedCodes()).toHaveLength(5);
    expect(await db.select().from(ownerLoginCodes)).toHaveLength(5);
  });

  it('a new code cancels the older unused one', async () => {
    await askCode(OWNER);
    const first = await waitForCode(1);
    await askCode(OWNER);
    const second = await waitForCode(2);

    if (first !== second) expect((await verify(first)).status).toBe(400);
    expect((await verify(second)).status).toBe(200);
  });
});

describe('entering the code', () => {
  it('logs the owner in with a 12-hour owner cookie of its own', async () => {
    await askCode(OWNER);
    const code = await waitForCode(1);
    const res = await verify(code);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    const raw = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith(`${ownerCookieName(env)}=`),
    )!;
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('Secure');
    expect(raw).toContain('SameSite=Lax');
    expect(raw).toContain('Path=/api/owner');
    expect(raw).toContain('Max-Age=43200');
    expect(ownerCookieName(env)).not.toBe(env.SESSION_COOKIE_NAME);

    const [session] = await db.select().from(ownerSessions);
    expect(session!.expiresAt.getTime()).toBe(NOW.getTime() + 12 * HOUR);
    expect(raw).not.toContain(session!.tokenHash);
    expect((await me(ownerCookieFrom(res))).body).toEqual({ ok: true });
  });

  it('refuses a wrong code', async () => {
    await askCode(OWNER);
    const code = await waitForCode(1);
    const wrong = code === '000000' ? '111111' : '000000';

    const res = await verify(wrong);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_CODE');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await db.select().from(ownerSessions)).toHaveLength(0);
  });

  it('refuses an expired code', async () => {
    await askCode(OWNER);
    const code = await waitForCode(1);
    clock = new Date(NOW.getTime() + 10 * MINUTE);

    const res = await verify(code);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_CODE');
  });

  it('accepts a code just before it expires', async () => {
    await askCode(OWNER);
    const code = await waitForCode(1);
    clock = new Date(NOW.getTime() + 10 * MINUTE - 1000);
    expect((await verify(code)).status).toBe(200);
  });

  it('refuses a used code', async () => {
    await askCode(OWNER);
    const code = await waitForCode(1);
    expect((await verify(code)).status).toBe(200);

    const again = await verify(code);
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_CODE');
  });

  it('refuses the 6th attempt even with the right code', async () => {
    await askCode(OWNER);
    const code = await waitForCode(1);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let n = 0; n < 5; n += 1) {
      expect((await verify(wrong)).status).toBe(400);
    }

    const res = await verify(code);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_CODE');
    expect(await db.select().from(ownerSessions)).toHaveLength(0);
  });

  it('accepts the right code on the 5th attempt', async () => {
    await askCode(OWNER);
    const code = await waitForCode(1);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let n = 0; n < 4; n += 1) await verify(wrong);
    expect((await verify(code)).status).toBe(200);
  });

  it('refuses the owner code entered with another address', async () => {
    await askCode(OWNER);
    const code = await waitForCode(1);
    const res = await verify(code, 'someone@example.test');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_CODE');
  });

  it('starts exactly one session when the right code is sent several times at once', async () => {
    await askCode(OWNER);
    const code = await waitForCode(1);

    const results = await Promise.all(Array.from({ length: 5 }, () => verify(code)));

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 400)).toHaveLength(4);
    expect(await db.select().from(ownerSessions)).toHaveLength(1);
  });
});

describe('the owner session', () => {
  it('answers 401 with no session', async () => {
    const res = await me();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('cannot be opened with a user session: Instagram, email or admin', async () => {
    for (const who of [await instagramUser(), await emailUser(), await adminUser()]) {
      const res = await me(who.cookie);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('never acts as a user', async () => {
    const cookie = await loginAsOwner();
    const res = await http(app).get('/api/me', cookie);
    expect(res.status).toBe(401);
    expect((await http(app).get('/api/admin/deals', cookie)).status).toBe(404);
  });

  it('is refused after 12 hours, with no renewal', async () => {
    const cookie = await loginAsOwner();

    clock = new Date(NOW.getTime() + 12 * HOUR - 1000);
    const late = await me(cookie);
    expect(late.status).toBe(200);
    expect(late.headers['set-cookie']).toBeUndefined();

    clock = new Date(NOW.getTime() + 12 * HOUR);
    const expired = await me(cookie);
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('ends when OWNER_EMAIL changes', async () => {
    const cookie = await loginAsOwner();
    const changed = createApp(buildTestEnv({ OWNER_EMAIL: 'new-owner@example.test' }), {
      now: () => clock,
    });

    expect((await me(cookie, changed)).status).toBe(401);
    expect((await me(cookie)).status).toBe(200);
  });

  it('logout ends the session and clears the cookie', async () => {
    const cookie = await loginAsOwner();

    const res = await http(app).send('post', '/api/owner/logout', cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    const cleared = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
      c.startsWith(`${ownerCookieName(env)}=`),
    )!;
    expect(cleared).toContain('Path=/api/owner');
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/);

    expect(await db.select().from(ownerSessions)).toHaveLength(0);
    expect((await me(cookie)).status).toBe(401);
  });

  it('logout answers 401 without a session', async () => {
    const res = await http(app).send('post', '/api/owner/logout');
    expect(res.status).toBe(401);
  });
});

describe('an empty OWNER_EMAIL', () => {
  it('closes login to every address and ends existing sessions, and the API still starts', async () => {
    const session = await loginAsOwner();

    for (const value of ['', '   ']) {
      const closed = createApp(buildTestEnv({ OWNER_EMAIL: value }), { now: () => clock });

      const res = await askCode(OWNER, closed);
      await settle();
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true, message: OWNER_LOGIN_CODE_SENT });
      expect(await db.select().from(ownerLoginCodes)).toHaveLength(1);
      expect(await db.select().from(emailLog)).toHaveLength(1);

      expect((await verify('123456', OWNER, closed)).status).toBe(400);
      expect((await me(session, closed)).status).toBe(401);
    }
  });
});

describe('rate limit', () => {
  it('refuses the 11th login request from one IP address in an hour with 429 and Retry-After', async () => {
    for (let n = 0; n < 10; n += 1) {
      expect((await askCode('someone@example.test')).status).toBe(200);
    }
    const res = await verify('123456', 'someone@example.test');
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });
});

describe('privacy', () => {
  it('never logs the code, the session token or the owner address', async () => {
    const sent: string[] = [];
    server.use(
      mswHttp.post('https://api.resend.com/emails', async ({ request }) => {
        sent.push(((await request.json()) as { text: string }).text);
        return HttpResponse.json({ id: 'resend_owner_1' });
      }),
    );
    const resend = createApp(buildTestEnv({ OWNER_EMAIL: OWNER, EMAIL_TRANSPORT: 'resend' }), {
      now: () => clock,
    });

    await askCode(OWNER, resend);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const code = /owner login code is (\d{6})/.exec(sent[0]!)![1]!;
    const res = await verify(code, OWNER, resend);
    expect(res.status).toBe(200);
    const cookie = ownerCookieFrom(res);
    const token = cookie.split('=')[1]!;
    await me(cookie, resend);
    await http(resend).send('post', '/api/owner/logout', cookie);
    await verify('000000', OWNER, resend);

    const logged = lines.join('\n');
    expect(lines.length).toBeGreaterThan(0);
    expect(logged).not.toContain(code);
    expect(logged).not.toContain(token);
    expect(logged.toLowerCase()).not.toContain(OWNER);
  });
});
