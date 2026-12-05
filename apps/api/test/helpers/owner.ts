import type { Env } from '../../src/env/index.js';
import { db } from '../../src/db/client.js';
import { ownerSessions } from '../../src/db/schema/index.js';
import {
  OWNER_SESSION_TTL_MS,
  currentOwnerEmailHash,
  generateOwnerToken,
  hashOwnerToken,
  ownerCookieName,
} from '../../src/owner/ownerAuth.js';

/**
 * An owner session made directly in the database, as a successful login would, and the cookie
 * that carries it. The login itself is covered by `test/owner/ownerLogin.test.ts`.
 */
export async function ownerSessionCookie(env: Env, now: Date): Promise<string> {
  const emailHash = currentOwnerEmailHash(env);
  if (!emailHash) throw new Error('OWNER_EMAIL is not set in this test env');
  const token = generateOwnerToken();
  await db.insert(ownerSessions).values({
    emailHash,
    tokenHash: hashOwnerToken(token),
    expiresAt: new Date(now.getTime() + OWNER_SESSION_TTL_MS),
  });
  return `${ownerCookieName(env)}=${token}`;
}
