import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/client.js';
import {
  emailLoginCodes,
  emailVerificationTokens,
  ownerLoginCodes,
  ownerSessions,
  rateLimiterPoints,
  sessions,
  users,
} from '../../src/db/schema/index.js';
import { cleanupJob } from '../../src/jobs/cleanup.js';
import { closeDb, resetDb, truncateAll } from '../db/testDb.js';
import { createUserWithSession } from '../helpers/auth.js';
import { DAY, RUN_AT, jobCtx } from './helpers.js';

beforeAll(resetDb);
beforeEach(truncateAll);
afterAll(closeDb);

const after = (ms: number) => new Date(RUN_AT.getTime() + ms);

describe('cleanup', () => {
  it('deletes expired sessions, verification links and email codes, and keeps the rest', async () => {
    const { user } = await createUserWithSession();
    await db.insert(sessions).values([
      { userId: user.id, tokenHash: 'expired-1', expiresAt: after(-1000) },
      { userId: user.id, tokenHash: 'expired-2', expiresAt: after(-DAY) },
      { userId: user.id, tokenHash: 'live', expiresAt: after(1000) },
    ]);
    const link = (hash: string, expiresAt: Date, usedAt: Date | null = null) => ({
      userId: user.id,
      email: 'a@example.com',
      tokenHash: hash,
      expiresAt,
      usedAt,
    });
    await db.insert(emailVerificationTokens).values([
      link('v-expired', after(-1000)),
      link('v-live', after(DAY)),
      // Used but not expired: left until it expires.
      link('v-used', after(DAY), after(-1000)),
    ]);
    const login = (hash: string, expiresAt: Date) => ({
      email: 'a@example.com',
      codeHash: hash,
      expiresAt,
    });
    await db
      .insert(emailLoginCodes)
      .values([
        login('c-expired', after(-1000)),
        login('c-expired-2', after(-DAY)),
        login('c-live', after(1000)),
      ]);

    const counts = await cleanupJob.run(jobCtx());

    expect(counts).toEqual({
      sessions: 2,
      verifyLinks: 1,
      emailLogins: 2,
      ownerLogins: 0,
      ownerSessions: 0,
      rateLimits: 0,
    });
    // createUserWithSession made one live session of its own.
    expect((await db.select().from(sessions)).map((s) => s.tokenHash)).toContain('live');
    expect((await db.select().from(sessions)).every((s) => s.expiresAt > RUN_AT)).toBe(true);
    expect(
      (await db.select().from(emailVerificationTokens)).map((t) => t.tokenHash).sort(),
    ).toEqual(['v-live', 'v-used']);
    expect((await db.select().from(emailLoginCodes)).map((c) => c.codeHash)).toEqual(['c-live']);
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it('does nothing when nothing has expired', async () => {
    await createUserWithSession();
    expect(await cleanupJob.run(jobCtx())).toEqual({
      sessions: 0,
      verifyLinks: 0,
      emailLogins: 0,
      ownerLogins: 0,
      ownerSessions: 0,
      rateLimits: 0,
    });
  });

  it('deletes owner codes made over an hour ago and expired owner sessions, and keeps the rest', async () => {
    const code = (hash: string, createdAt: Date) => ({
      emailHash: 'owner-hash',
      codeHash: hash,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + 10 * 60 * 1000),
    });
    await db.insert(ownerLoginCodes).values([
      code('o-old', after(-61 * 60 * 1000)),
      code('o-old-2', after(-DAY)),
      // Expired, but still within the hour: it counts toward the 5 an hour, so it stays.
      code('o-expired-in-hour', after(-30 * 60 * 1000)),
      code('o-live', after(-60 * 1000)),
    ]);
    await db.insert(ownerSessions).values([
      { emailHash: 'owner-hash', tokenHash: 'os-expired', expiresAt: after(-1000) },
      { emailHash: 'owner-hash', tokenHash: 'os-live', expiresAt: after(1000) },
    ]);

    const counts = await cleanupJob.run(jobCtx());

    expect(counts).toMatchObject({ ownerLogins: 2, ownerSessions: 1 });
    expect((await db.select().from(ownerLoginCodes)).map((c) => c.codeHash).sort()).toEqual([
      'o-expired-in-hour',
      'o-live',
    ]);
    expect((await db.select().from(ownerSessions)).map((s) => s.tokenHash)).toEqual(['os-live']);
  });

  it('deletes rate limit rows more than an hour past their expiry, and keeps the rest', async () => {
    const row = (key: string, expire: number | null) => ({ key, points: 1, expire });
    await db
      .insert(rateLimiterPoints)
      .values([
        row('old', after(-61 * 60 * 1000).getTime()),
        row('just-expired', after(-60 * 1000).getTime()),
        row('live', after(60 * 1000).getTime()),
        row('no-expiry', null),
      ]);

    expect(await cleanupJob.run(jobCtx())).toMatchObject({ rateLimits: 1 });
    expect((await db.select().from(rateLimiterPoints)).map((r) => r.key).sort()).toEqual([
      'just-expired',
      'live',
      'no-expiry',
    ]);
  });
});
