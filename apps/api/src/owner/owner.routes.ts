import {
  OWNER_LOGIN_CODE_INVALID,
  OWNER_LOGIN_CODE_SENT,
  type OwnerOkResponse,
  ownerLoginCodeSchema,
  ownerLoginVerifySchema,
} from '@valueskins/shared';
import { eq } from 'drizzle-orm';
import { Router } from 'express';
import type { ApiContext } from '../context.js';
import { db } from '../db/client.js';
import { ownerSessions } from '../db/schema/index.js';
import { send } from '../email/send.js';
import { AppError } from '../errors/AppError.js';
import { logger } from '../logging/logger.js';
import { ownerLoginIpLimiter } from '../rateLimit/limiters.js';
import { issueOwnerCode, verifyOwnerCode } from './codes.js';
import { requireOwner } from './guard.js';
import {
  OWNER_CODE_TTL_MINUTES,
  clearOwnerCookie,
  currentOwnerEmailHash,
  hashOwnerEmail,
  normalizeOwnerEmail,
  sameHash,
  setOwnerCookie,
} from './ownerAuth.js';

/** Not a hexadecimal HMAC, so no owner row ever has it. */
const NO_OWNER_HASH = 'none';

/**
 * The owner page's login, session check and logout (SPEC 12a). Always mounted, and independent of
 * `AUTH_EMAIL_ENABLED`: with `OWNER_EMAIL` empty the login routes answer as usual and nothing
 * works. The existing /admin pages and `ADMIN_INSTAGRAM_USER_IDS` have nothing to do with it.
 */
export function ownerRoutes(ctx: ApiContext): Router {
  const router = Router();
  const { env } = ctx;
  const guard = requireOwner(ctx);

  /** The owner's hash when `email` is the owner's address, else null. Constant time. */
  function ownerHashFor(email: string): string | null {
    const ownerHash = currentOwnerEmailHash(env);
    if (!ownerHash) return null;
    return sameHash(hashOwnerEmail(env, email), ownerHash) ? ownerHash : null;
  }

  router.post('/api/owner/login/code', ownerLoginIpLimiter, (req, res, next) => {
    try {
      const input = ownerLoginCodeSchema.parse(req.body);
      const ownerHash = ownerHashFor(input.email);
      const now = ctx.now();
      // The same answer, at the same speed, for every address: the code is made and sent after the
      // response, so neither the body nor the timing shows which address is the owner's.
      const body: OwnerOkResponse = { ok: true, message: OWNER_LOGIN_CODE_SENT };
      res.json(body);
      if (ownerHash) {
        void sendOwnerCode(normalizeOwnerEmail(input.email), ownerHash, now);
      }
    } catch (error) {
      next(error);
    }
  });

  async function sendOwnerCode(to: string, ownerHash: string, now: Date): Promise<void> {
    try {
      const code = await issueOwnerCode(env, ownerHash, now);
      if (!code) return;
      // After the commit. The stored copy in email_log never holds the code.
      await send('OWNER_LOGIN_CODE', to, { code, expiresInMinutes: OWNER_CODE_TTL_MINUTES }, env, {
        now,
        redactInLog: [code],
      });
    } catch (err) {
      logger.error({ err }, 'owner login: could not issue a code');
    }
  }

  router.post('/api/owner/login/verify', ownerLoginIpLimiter, async (req, res, next) => {
    try {
      const input = ownerLoginVerifySchema.parse(req.body);
      // Any other address runs the same lookup with a hash no row can have, so the answer takes as
      // long for it as for the owner's address and the timing shows nothing.
      const ownerHash = ownerHashFor(input.email) ?? NO_OWNER_HASH;
      const token = await verifyOwnerCode(env, ownerHash, input.code, ctx.now());
      if (!token) throw new AppError('INVALID_CODE', 400, OWNER_LOGIN_CODE_INVALID);
      setOwnerCookie(res, env, token);
      const body: OwnerOkResponse = { ok: true };
      res.json(body);
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/me', guard, (_req, res) => {
    res.set('Cache-Control', 'no-store');
    const body: OwnerOkResponse = { ok: true };
    res.json(body);
  });

  router.post('/api/owner/logout', guard, async (req, res, next) => {
    try {
      if (req.owner)
        await db.delete(ownerSessions).where(eq(ownerSessions.id, req.owner.sessionId));
      clearOwnerCookie(res, env);
      const body: OwnerOkResponse = { ok: true };
      res.json(body);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
