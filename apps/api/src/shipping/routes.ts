import { shippingAddressInputSchema } from '@valueskins/shared';
import { Router } from 'express';
import { requireOnboarded, requireRole } from '../auth/guards.js';
import type { ApiContext } from '../context.js';
import { shippingAddressLimiter } from '../rateLimit/limiters.js';
import { readShippingAddress, saveShippingAddress } from './service.js';

/** The shipping address of a products deal (SPEC 7.2a). Never cached. */
export function shippingRoutes(ctx: ApiContext): Router {
  const router = Router();

  router.put(
    '/api/deals/:id/shipping-address',
    requireRole('CREATOR'),
    requireOnboarded,
    shippingAddressLimiter,
    async (req, res, next) => {
      try {
        const input = shippingAddressInputSchema.parse(req.body);
        res.set('Cache-Control', 'no-store');
        res.json(await saveShippingAddress(ctx, req.user!, req.params.id, input));
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/api/deals/:id/shipping-address', requireOnboarded, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      res.json(await readShippingAddress(ctx, req.user!, req.params.id));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
