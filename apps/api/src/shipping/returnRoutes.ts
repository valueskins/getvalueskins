import {
  returnConfirmSchema,
  returnNotReceivedSchema,
  shipmentRecordSchema,
} from '@valueskins/shared';
import { Router } from 'express';
import { requireOnboarded, requireRole } from '../auth/guards.js';
import type { ApiContext } from '../context.js';
import { buildDealDetail } from '../deals/dealDetail.js';
import { returnDecisionLimiter, returnRecordLimiter } from '../rateLimit/limiters.js';
import { confirmReturn, markReturnNotReceived, recordReturn } from './returns.js';

/** The returns of a products deal (SPEC 7.2c): the creator records one, the deal's brand decides it. */
export function returnRoutes(ctx: ApiContext): Router {
  const router = Router();

  router.post(
    '/api/deals/:id/returns',
    requireRole('CREATOR'),
    requireOnboarded,
    returnRecordLimiter,
    async (req, res, next) => {
      try {
        const input = shipmentRecordSchema.parse(req.body);
        const productReturn = await recordReturn(ctx, req.user!, req.params.id, input);
        res.status(201).json({ productReturn });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/api/returns/:id/confirm',
    requireRole('BRAND'),
    requireOnboarded,
    returnDecisionLimiter,
    async (req, res, next) => {
      try {
        returnConfirmSchema.parse(req.body ?? {});
        const { productReturn, deal } = await confirmReturn(ctx, req.user!, req.params.id);
        res.json({
          productReturn,
          deal: await buildDealDetail(deal, req.user!, ctx.now(), ctx.env),
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/api/returns/:id/not-received',
    requireRole('BRAND'),
    requireOnboarded,
    returnDecisionLimiter,
    async (req, res, next) => {
      try {
        const input = returnNotReceivedSchema.parse(req.body);
        const { productReturn, deal } = await markReturnNotReceived(
          ctx,
          req.user!,
          req.params.id,
          input,
        );
        res.json({
          productReturn,
          deal: await buildDealDetail(deal, req.user!, ctx.now(), ctx.env),
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
