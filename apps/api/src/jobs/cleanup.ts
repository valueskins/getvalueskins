import { lt } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  emailLoginCodes,
  emailVerificationTokens,
  ownerLoginCodes,
  ownerSessions,
  rateLimiterPoints,
  sessions,
} from '../db/schema/index.js';
import { OWNER_CODE_WINDOW_MS } from '../owner/ownerAuth.js';
import type { JobCounts, JobDefinition } from './types.js';

/** A rate limit row is kept this long after it expires. */
const RATE_LIMIT_ROW_KEEP_MS = 60 * 60 * 1000;

/**
 * Daily at 08:30 India Standard Time, after the API wakes at 07:00: delete expired sessions, email verification links and email sign-in codes,
 * expired owner sessions, and owner login codes made more than an hour ago (SPEC 12a). An owner code dies after 10
 * minutes, but it still counts toward the 5 an hour until the hour has passed, so it is kept that long.
 * Rate limit rows more than an hour past their expiry are deleted here too.
 * An expired row is dead already, so this only keeps the tables small. The count names avoid the
 * words the logger redacts.
 */
export const cleanupJob: JobDefinition = {
  name: 'cleanup',
  schedule: '30 8 * * *',
  description:
    'Delete expired sessions, email verification links, email sign-in codes, owner logins and rate limit rows',
  async run(ctx): Promise<JobCounts> {
    const now = ctx.now();
    const expiredSessions = await db.delete(sessions).where(lt(sessions.expiresAt, now));
    const expiredLinks = await db
      .delete(emailVerificationTokens)
      .where(lt(emailVerificationTokens.expiresAt, now));
    const expiredLogins = await db
      .delete(emailLoginCodes)
      .where(lt(emailLoginCodes.expiresAt, now));
    const oldOwnerLogins = await db
      .delete(ownerLoginCodes)
      .where(lt(ownerLoginCodes.createdAt, new Date(now.getTime() - OWNER_CODE_WINDOW_MS)));
    const expiredOwnerSessions = await db
      .delete(ownerSessions)
      .where(lt(ownerSessions.expiresAt, now));
    const oldRateLimits = await db
      .delete(rateLimiterPoints)
      .where(lt(rateLimiterPoints.expire, now.getTime() - RATE_LIMIT_ROW_KEEP_MS));
    return {
      sessions: expiredSessions.rowCount ?? 0,
      ownerLogins: oldOwnerLogins.rowCount ?? 0,
      ownerSessions: expiredOwnerSessions.rowCount ?? 0,
      verifyLinks: expiredLinks.rowCount ?? 0,
      emailLogins: expiredLogins.rowCount ?? 0,
      rateLimits: oldRateLimits.rowCount ?? 0,
    };
  },
};
