import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { ownerLoginCodes, ownerSessions } from '../db/schema/index.js';
import type { Env } from '../env/index.js';
import {
  OWNER_CODES_PER_HOUR,
  OWNER_CODE_MAX_ATTEMPTS,
  OWNER_CODE_TTL_MS,
  OWNER_CODE_WINDOW_MS,
  OWNER_SESSION_TTL_MS,
  generateOwnerCode,
  generateOwnerToken,
  hashOwnerCode,
  hashOwnerToken,
  sameHash,
} from './ownerAuth.js';

/**
 * Creates a code for the owner, or nothing when 5 were already made in the last hour (SPEC 12a: the
 * caller answers the same either way, so the limit never shows which address is the owner's). One
 * transaction under an advisory lock, so parallel requests cannot pass the limit. Older unused codes
 * stop working. Returns the plain code to email, which is never stored.
 */
export async function issueOwnerCode(
  env: Env,
  emailHash: string,
  now: Date,
): Promise<string | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('owner-login-code'))`);

    const windowStart = new Date(now.getTime() - OWNER_CODE_WINDOW_MS);
    const [recent] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(ownerLoginCodes)
      .where(
        and(eq(ownerLoginCodes.emailHash, emailHash), gt(ownerLoginCodes.createdAt, windowStart)),
      );
    if ((recent?.count ?? 0) >= OWNER_CODES_PER_HOUR) return null;

    await tx
      .update(ownerLoginCodes)
      .set({ usedAt: now })
      .where(and(eq(ownerLoginCodes.emailHash, emailHash), isNull(ownerLoginCodes.usedAt)));

    const code = generateOwnerCode();
    await tx.insert(ownerLoginCodes).values({
      emailHash,
      codeHash: hashOwnerCode(env, emailHash, code),
      expiresAt: new Date(now.getTime() + OWNER_CODE_TTL_MS),
      createdAt: now,
    });
    return code;
  });
}

/**
 * Checks a code against the owner's newest unused one and, when it is right, uses it up and starts
 * a 12-hour owner session in the same transaction. The row is locked, so two parallel tries with
 * the right code start one session. A code that has expired or already had 5 wrong tries is
 * refused before it is compared. Returns the session token, or null for every kind of failure.
 */
export async function verifyOwnerCode(
  env: Env,
  emailHash: string,
  code: string,
  now: Date,
): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(ownerLoginCodes)
      .where(and(eq(ownerLoginCodes.emailHash, emailHash), isNull(ownerLoginCodes.usedAt)))
      .orderBy(desc(ownerLoginCodes.createdAt))
      .limit(1)
      .for('update');

    if (!row) return null;
    if (row.expiresAt.getTime() <= now.getTime()) return null;
    if (row.attempts >= OWNER_CODE_MAX_ATTEMPTS) return null;

    if (!sameHash(row.codeHash, hashOwnerCode(env, emailHash, code))) {
      await tx
        .update(ownerLoginCodes)
        .set({ attempts: sql`${ownerLoginCodes.attempts} + 1` })
        .where(eq(ownerLoginCodes.id, row.id));
      return null;
    }

    await tx.update(ownerLoginCodes).set({ usedAt: now }).where(eq(ownerLoginCodes.id, row.id));

    const token = generateOwnerToken();
    await tx.insert(ownerSessions).values({
      emailHash,
      tokenHash: hashOwnerToken(token),
      expiresAt: new Date(now.getTime() + OWNER_SESSION_TTL_MS),
      createdAt: now,
    });
    return token;
  });
}
