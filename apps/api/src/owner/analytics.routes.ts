import {
  ownerBrandListQuerySchema,
  ownerCsvFilename,
  ownerExportBrandsQuerySchema,
  ownerExportCreatorsQuerySchema,
  ownerExportDealsQuerySchema,
  ownerExportMonthsQuerySchema,
  type OwnerCsvSection,
  ownerAttentionQuerySchema,
  ownerDealDetailQuerySchema,
  ownerKindOf,
  ownerFunnelQuerySchema,
  ownerLeaderboardsQuerySchema,
  ownerHealthQuerySchema,
  ownerInProgressQuerySchema,
  ownerCreatorListQuerySchema,
  ownerDealListQuerySchema,
  ownerSummaryQuerySchema,
  ownerUsersSummaryQuerySchema,
  type OwnerOkResponse,
  type OwnerSettlementsResponse,
} from '@valueskins/shared';
import { Router, type Response } from 'express';
import type { ApiContext } from '../context.js';
import { ownerDealVisibilityLimiter, ownerExportLimiter } from '../rateLimit/limiters.js';
import { requireOwner } from './guard.js';
import { getOwnerDeal, listOwnerDeals } from './deals.js';
import { brandsCsv, creatorsCsv, dealsCsv, monthsCsv } from './export.js';
import { ownerAttention } from './attention.js';
import { ownerFunnel } from './funnel.js';
import { ownerHealth } from './health.js';
import { hideDeal, unhideDeal } from './hidden.js';
import { ownerLeaderboards } from './leaderboards.js';
import { ownerMoneyInProgress } from './progress.js';
import { listOwnerBrands, listOwnerCreators, ownerUsersSummary } from './people.js';
import { UNAVAILABLE, type OwnerRazorpay } from './razorpayData.js';
import { ownerSummaryWithTrends } from './trends.js';

/** Sends a CSV file: an attachment named by the shared helper, never cached (SPEC 12a). */
function sendCsv(
  res: Response,
  section: OwnerCsvSection,
  query: { from?: string; to?: string },
  body: string,
): void {
  const range = query.from && query.to ? { from: query.from, to: query.to } : null;
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${ownerCsvFilename(section, range)}"`,
    'Cache-Control': 'no-store',
  });
  res.send(body);
}

const rangeOf = (query: { from?: string; to?: string }) =>
  query.from && query.to ? { from: query.from, to: query.to } : null;

/**
 * The owner page's numbers, its deal table and deal pages, and hiding deals (SPEC 12a). Every route
 * is behind `requireOwner`; the limiter on the two writes comes after it, because it counts per
 * owner session.
 */
export function ownerAnalyticsRoutes(ctx: ApiContext, razorpay: OwnerRazorpay): Router {
  const router = Router();
  const guard = requireOwner(ctx);

  router.get('/api/owner/summary', guard, async (req, res, next) => {
    try {
      const query = ownerSummaryQuerySchema.parse(req.query);
      const range = query.from && query.to ? { from: query.from, to: query.to } : null;
      res.set('Cache-Control', 'no-store');
      res.json(await ownerSummaryWithTrends(range, ctx.now(), razorpay, ownerKindOf(query)));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/users/summary', guard, async (req, res, next) => {
    try {
      const query = ownerUsersSummaryQuerySchema.parse(req.query);
      const range = query.from && query.to ? { from: query.from, to: query.to } : null;
      res.set('Cache-Control', 'no-store');
      res.json(await ownerUsersSummary(range, ctx.now()));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/creators', guard, async (req, res, next) => {
    try {
      const query = ownerCreatorListQuerySchema.parse(req.query);
      res.set('Cache-Control', 'no-store');
      res.json(await listOwnerCreators(query, ctx.now()));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/brands', guard, async (req, res, next) => {
    try {
      const query = ownerBrandListQuerySchema.parse(req.query);
      res.set('Cache-Control', 'no-store');
      res.json(await listOwnerBrands(query));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/in-progress', guard, async (req, res, next) => {
    try {
      const query = ownerInProgressQuerySchema.parse(req.query);
      res.set('Cache-Control', 'no-store');
      res.json(await ownerMoneyInProgress(ctx.now(), ownerKindOf(query)));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/attention', guard, async (req, res, next) => {
    try {
      const query = ownerAttentionQuerySchema.parse(req.query);
      res.set('Cache-Control', 'no-store');
      res.json(await ownerAttention(ctx.now(), ownerKindOf(query)));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/health', guard, async (req, res, next) => {
    try {
      const query = ownerHealthQuerySchema.parse(req.query);
      const range = query.from && query.to ? { from: query.from, to: query.to } : null;
      res.set('Cache-Control', 'no-store');
      res.json(await ownerHealth(range, ctx.now(), ownerKindOf(query)));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/funnel', guard, async (req, res, next) => {
    try {
      const query = ownerFunnelQuerySchema.parse(req.query);
      const range = query.from && query.to ? { from: query.from, to: query.to } : null;
      res.set('Cache-Control', 'no-store');
      res.json(await ownerFunnel(range, ownerKindOf(query)));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/leaderboards', guard, async (req, res, next) => {
    try {
      const query = ownerLeaderboardsQuerySchema.parse(req.query);
      const range = query.from && query.to ? { from: query.from, to: query.to } : null;
      res.set('Cache-Control', 'no-store');
      res.json(await ownerLeaderboards(range, ownerKindOf(query)));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/settlements', guard, async (_req, res, next) => {
    try {
      const settlements = await razorpay.latestSettlements();
      const body: OwnerSettlementsResponse = {
        settlements: settlements === UNAVAILABLE ? null : settlements,
      };
      res.set('Cache-Control', 'no-store');
      res.json(body);
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/deals', guard, async (req, res, next) => {
    try {
      const query = ownerDealListQuerySchema.parse(req.query);
      res.set('Cache-Control', 'no-store');
      res.json(await listOwnerDeals(query, razorpay));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/deals/:id', guard, async (req, res, next) => {
    try {
      const query = ownerDealDetailQuerySchema.parse(req.query);
      res.set('Cache-Control', 'no-store');
      res.json(await getOwnerDeal(req.params.id, razorpay, ctx.env, ownerKindOf(query), ctx.now()));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/export/deals', guard, ownerExportLimiter, async (req, res, next) => {
    try {
      const query = ownerExportDealsQuerySchema.parse(req.query);
      sendCsv(res, 'deals', query, await dealsCsv(query, razorpay));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/export/months', guard, ownerExportLimiter, async (req, res, next) => {
    try {
      const query = ownerExportMonthsQuerySchema.parse(req.query);
      sendCsv(
        res,
        'months',
        query,
        await monthsCsv(rangeOf(query), ctx.now(), razorpay, ownerKindOf(query)),
      );
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/export/creators', guard, ownerExportLimiter, async (req, res, next) => {
    try {
      const query = ownerExportCreatorsQuerySchema.parse(req.query);
      sendCsv(res, 'creators', query, await creatorsCsv(query, ctx.now()));
    } catch (error) {
      next(error);
    }
  });

  router.get('/api/owner/export/brands', guard, ownerExportLimiter, async (req, res, next) => {
    try {
      const query = ownerExportBrandsQuerySchema.parse(req.query);
      sendCsv(res, 'brands', query, await brandsCsv(query));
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
