import { PUBLISH_LIMIT_MESSAGE } from '@valueskins/shared';
import type { Request } from 'express';
import { createKeyedLimiter, createRateLimiter } from './factory.js';

/** SPEC 13: 100 per minute, per user (falling back to IP for anonymous requests). */
export const globalUserLimiter = createRateLimiter({
  points: 100,
  duration: 60,
  keyPrefix: 'user',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/**
 * SPEC 13's two IP-scoped rows. Built and exported, but not yet attached to
 * any route: the real signup/login endpoints they gate don't exist yet.
 * dev-login is a dev/test bypass, not that endpoint — deliberately not
 * rate-limited by loginIpLimiter, so it doesn't break local dev/test loops.
 */
export const signupIpLimiter = createRateLimiter({
  points: 5,
  duration: 60 * 60,
  keyPrefix: 'signup',
  keyFn: (req: Request) => req.ip ?? 'unknown',
});

export const loginIpLimiter = createRateLimiter({
  points: 20,
  duration: 60 * 60,
  blockDuration: 15 * 60,
  keyPrefix: 'login',
  keyFn: (req: Request) => req.ip ?? 'unknown',
});

/**
 * SPEC 13 and 12a: owner login (asking for a code and entering it), 10 per hour per IP, then a
 * 15-minute block. Its own bucket, so staging's user email sign-in never shares it. Never keyed on
 * the address typed, which would store it.
 */
export const ownerLoginIpLimiter = createRateLimiter({
  points: 10,
  duration: 60 * 60,
  blockDuration: 15 * 60,
  keyPrefix: 'owner-login',
  keyFn: (req: Request) => req.ip ?? 'unknown',
});

/**
 * SPEC 13 and 12a: hiding a deal from the owner page and showing it again, 60 an hour per owner
 * session (both together). It runs after `requireOwner`, so `req.owner` is set.
 */
export const ownerDealVisibilityLimiter = createRateLimiter({
  points: 60,
  duration: 60 * 60,
  keyPrefix: 'owner-deal-visibility',
  keyFn: (req: Request) => (req.owner ? `owner:${req.owner.sessionId}` : `ip:${req.ip}`),
});

/**
 * SPEC 13 and 12a: CSV downloads from the owner page, 30 an hour per owner session (all four
 * together). It runs after `requireOwner`, so `req.owner` is set.
 */
export const ownerExportLimiter = createRateLimiter({
  points: 30,
  duration: 60 * 60,
  keyPrefix: 'owner-export',
  keyFn: (req: Request) => (req.owner ? `owner:${req.owner.sessionId}` : `ip:${req.ip}`),
});

/** SPEC 13: email verification resend, 5 per hour per user. */
export const emailVerificationLimiter = createRateLimiter({
  points: 5,
  duration: 60 * 60,
  keyPrefix: 'email-verification',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/** SPEC 13: opening an email verification link, 30 per hour per IP. The route is public. */
export const emailVerifyLimiter = createRateLimiter({
  points: 30,
  duration: 60 * 60,
  keyPrefix: 'email-verify',
  keyFn: (req: Request) => `ip:${req.ip}`,
});

/** SPEC 13: publish deal, 10 per 24 hours per brand. Consumed by the handler once the draft is valid. */
export const consumePublishDealLimit = createKeyedLimiter({
  points: 10,
  duration: 24 * 60 * 60,
  keyPrefix: 'publish-deal',
  error: { code: 'PUBLISH_LIMIT', message: PUBLISH_LIMIT_MESSAGE },
});

/** SPEC 13: apply, 20 per 24 hours per creator. Consumed by the handler once the application is allowed. */
export const consumeApplyLimit = createKeyedLimiter({
  points: 20,
  duration: 24 * 60 * 60,
  keyPrefix: 'apply',
});

/** SPEC 13: saving the profile details, 10 per hour per user. */
export const profileLimiter = createRateLimiter({
  points: 10,
  duration: 60 * 60,
  keyPrefix: 'profile',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/** SPEC 13: saving payout UPI details, 10 per hour per creator. */
export const payoutUpiLimiter = createRateLimiter({
  points: 10,
  duration: 60 * 60,
  keyPrefix: 'payout-upi',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/** SPEC 13: saving a shipping address, 10 per hour per user. */
export const shippingAddressLimiter = createRateLimiter({
  points: 10,
  duration: 60 * 60,
  keyPrefix: 'shipping-address',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/** SPEC 13: dispute, 3 per deal per 24 hours per user. Key it `${userId}:${dealId}`. */
export const consumeDisputeLimit = createKeyedLimiter({
  points: 3,
  duration: 24 * 60 * 60,
  keyPrefix: 'dispute',
});

/** SPEC 13: recording a direct payment, 10 per hour per brand. */
export const directPaymentRecordLimiter = createRateLimiter({
  points: 10,
  duration: 60 * 60,
  keyPrefix: 'direct-payment-record',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/** SPEC 13: confirming a direct payment or saying it did not arrive, 20 per hour per creator. */
export const directPaymentDecisionLimiter = createRateLimiter({
  points: 20,
  duration: 60 * 60,
  keyPrefix: 'direct-payment-decision',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/** SPEC 13: recording a shipment, 10 per hour per brand. */
export const shipmentRecordLimiter = createRateLimiter({
  points: 10,
  duration: 60 * 60,
  keyPrefix: 'shipment-record',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/** SPEC 13: confirming a shipment or saying it did not arrive, 20 per hour per creator. */
export const shipmentDecisionLimiter = createRateLimiter({
  points: 20,
  duration: 60 * 60,
  keyPrefix: 'shipment-decision',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/** SPEC 13: recording a return, 10 per hour per creator. */
export const returnRecordLimiter = createRateLimiter({
  points: 10,
  duration: 60 * 60,
  keyPrefix: 'return-record',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});

/** SPEC 13: confirming a return or saying it did not come back, 20 per hour per brand. */
export const returnDecisionLimiter = createRateLimiter({
  points: 20,
  duration: 60 * 60,
  keyPrefix: 'return-decision',
  keyFn: (req: Request) => req.user?.id ?? `ip:${req.ip}`,
});
