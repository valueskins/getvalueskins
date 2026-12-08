import {
  shipmentNotReceivedSchema,
  shipmentReceivedSchema,
  shipmentRecordSchema,
} from '@valueskins/shared';
import { Router } from 'express';
import { requireOnboarded, requireRole } from '../auth/guards.js';
import type { ApiContext } from '../context.js';
import { buildDealDetail } from '../deals/dealDetail.js';
import { shipmentDecisionLimiter, shipmentRecordLimiter } from '../rateLimit/limiters.js';
import { confirmShipmentReceived, markShipmentNotReceived, recordShipment } from './shipments.js';

/** The shipments of a products deal (SPEC 7.2b): the brand records one, the confirmed creator decides it. */
export function shipmentRoutes(ctx: ApiContext): Router {
  const router = Router();

  router.post(
    '/api/deals/:id/shipments',
    requireRole('BRAND'),
    requireOnboarded,
    shipmentRecordLimiter,
    async (req, res, next) => {
      try {
        const input = shipmentRecordSchema.parse(req.body);
        const shipment = await recordShipment(ctx, req.user!, req.params.id, input);
        res.status(201).json({ shipment });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/api/shipments/:id/received',
    requireRole('CREATOR'),
    requireOnboarded,
    shipmentDecisionLimiter,
    async (req, res, next) => {
      try {
        shipmentReceivedSchema.parse(req.body ?? {});
        const { shipment, deal } = await confirmShipmentReceived(ctx, req.user!, req.params.id);
        res.json({ shipment, deal: await buildDealDetail(deal, req.user!, ctx.now(), ctx.env) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/api/shipments/:id/not-received',
    requireRole('CREATOR'),
    requireOnboarded,
    shipmentDecisionLimiter,
    async (req, res, next) => {
      try {
        const input = shipmentNotReceivedSchema.parse(req.body);
        const { shipment, deal } = await markShipmentNotReceived(
          ctx,
          req.user!,
          req.params.id,
          input,
        );
        res.json({ shipment, deal: await buildDealDetail(deal, req.user!, ctx.now(), ctx.env) });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
