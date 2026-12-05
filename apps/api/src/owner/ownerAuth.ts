import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Response } from 'express';
import { cookieOptions } from '../auth/cookies.js';
import type { Env } from '../env/index.js';

/** SPEC 12a: the numbers of owner login. */
export const OWNER_CODE_TTL_MINUTES = 10;
export const OWNER_CODE_TTL_MS = OWNER_CODE_TTL_MINUTES * 60 * 1000;
export const OWNER_CODE_MAX_ATTEMPTS = 5;
export const OWNER_CODES_PER_HOUR = 5;
export const OWNER_CODE_WINDOW_MS = 60 * 60 * 1000;
export const OWNER_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

/** The owner cookie is only ever sent to the owner routes. */
export const OWNER_COOKIE_PATH = '/api/owner';

/** Its own name next to the user session cookie, so staging and production never share one on `.valueskins.com`. */
export function ownerCookieName(env: Pick<Env, 'SESSION_COOKIE_NAME'>): string {
  return `${env.SESSION_COOKIE_NAME}_owner`;
}

export function normalizeOwnerEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hmacHex(env: Pick<Env, 'SESSION_SECRET'>, value: string): string {
  return createHmac('sha256', env.SESSION_SECRET).update(value).digest('hex');
}

/** What the owner tables store instead of the address. */
export function hashOwnerEmail(env: Pick<Env, 'SESSION_SECRET'>, email: string): string {
  return hmacHex(env, `owner-email:${normalizeOwnerEmail(email)}`);
}

/** The hash of `OWNER_EMAIL`, or null when it is not set and owner login is closed. */
export function currentOwnerEmailHash(
  env: Pick<Env, 'SESSION_SECRET' | 'OWNER_EMAIL'>,
): string | null {
  return env.OWNER_EMAIL ? hashOwnerEmail(env, env.OWNER_EMAIL) : null;
}

export function hashOwnerCode(
  env: Pick<Env, 'SESSION_SECRET'>,
  emailHash: string,
  code: string,
): string {
  return hmacHex(env, `owner-code:${emailHash}:${code}`);
}

export function hashOwnerToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Equal hexadecimal hashes, compared in constant time. */
export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

export function generateOwnerCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function generateOwnerToken(): string {
  return randomBytes(32).toString('base64url');
}

export function setOwnerCookie(res: Response, env: Env, token: string): void {
  res.cookie(
    ownerCookieName(env),
    token,
    cookieOptions(env, OWNER_SESSION_TTL_MS, OWNER_COOKIE_PATH),
  );
}

export function clearOwnerCookie(res: Response, env: Env): void {
  res.clearCookie(ownerCookieName(env), cookieOptions(env, 0, OWNER_COOKIE_PATH));
}
