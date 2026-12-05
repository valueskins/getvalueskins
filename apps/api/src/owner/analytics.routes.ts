import {
  ownerDealListQuerySchema,
  ownerSummaryQuerySchema,
  type OwnerOkResponse,
} from '@valueskins/shared';
import { Router } from 'express';
import type { ApiContext } from '../context.js';
import { ownerDealVisibilityLimiter } from '../rateLimit/limiters.js';
import { requireOwner } from './guard.js';
import { getOwnerDeal, listOwnerDeals } from './deals.js';
import { hideDeal, unhideDeal } from './hidden.js';
import { ownerSummary } from './summary.js';

/**
 * The owner page's numbers, its deal table and deal pages, and hiding deals (SPEC 12a). Every route
 * is behind `requireOwner`; the limiter on the two writes comes after it, because it counts per
 * owner session.
 */
export function ownerAnalyticsRoutes(ctx: ApiContext): Router {
  const router = Router();
  const guard = requireOwner(ctx);

  router.get('/api/owner/summary', guard, async (req, res, next) => {
    try {
      const query = ownerSummaryQuerySchema.parse(req.query);
      const range = query.from && query.to ? { from: query.from, to: query.to } : null;
      res.set('Cache-Control', 'no-store');
      res.json(await ownerSummary(range, ctx.now()));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/deals', guard, async (req, res, next) => {
    try {
      const query = ownerDealListQuerySchema.parse(req.query);
      res.set('Cache-Control', 'no-store');
      res.json(await listOwnerDeals(query));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/deals/:id', guard, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json(await getOwnerDeal(req.params.id));
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/api/owner/deals/:id/hide',
    guard,
    ownerDealVisibilityLimiter,
    async (req, res, next) => {
      try {
        await hideDeal(req.params.id, ctx.now());
        const body: OwnerOkResponse = { ok: true };
        res.json(body);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/api/owner/deals/:id/unhide',
    guard,
    ownerDealVisibilityLimiter,
    async (req, res, next) => {
      try {
        await unhideDeal(req.params.id);
        const body: OwnerOkResponse = { ok: true };
        res.json(body);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
