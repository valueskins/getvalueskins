import { OWNER_LOGIN_REQUIRED } from '@valueskins/shared';
import { and, eq, gt } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { getCookie } from '../auth/cookies.js';
import { tagged } from '../auth/guards.js';
import type { ApiContext } from '../context.js';
import { db } from '../db/client.js';
import { ownerSessions } from '../db/schema/index.js';
import { AppError } from '../errors/AppError.js';
import { currentOwnerEmailHash, hashOwnerToken, ownerCookieName, sameHash } from './ownerAuth.js';
import './types.js';

/**
 * The one guard for every owner route except the two login routes (SPEC 12a). It reads only the
 * owner cookie, never the user session, and sets `req.owner`, never `req.user`. A session counts
 * while it is under 12 hours old and was made for the address `OWNER_EMAIL` holds now: an empty or
 * changed `OWNER_EMAIL` ends every owner session. Anything else is 401.
 */
export function requireOwner(ctx: ApiContext) {
  return tagged(async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const ownerHash = currentOwnerEmailHash(ctx.env);
      const token = getCookie(req, ownerCookieName(ctx.env));
      if (!ownerHash || !token) {
        next(new AppError('UNAUTHENTICATED', 401, OWNER_LOGIN_REQUIRED));
        return;
      }
      const [session] = await db
        .select({ id: ownerSessions.id, emailHash: ownerSessions.emailHash })
        .from(ownerSessions)
        .where(
          and(
            eq(ownerSessions.tokenHash, hashOwnerToken(token)),
            gt(ownerSessions.expiresAt, ctx.now()),
          ),
        )
        .limit(1);
      if (!session || !sameHash(session.emailHash, ownerHash)) {
        next(new AppError('UNAUTHENTICATED', 401, OWNER_LOGIN_REQUIRED));
        return;
      }
      req.owner = { sessionId: session.id };
      next();
    } catch (error) {
      next(error);
    }
  }, 'requireOwner');
}
