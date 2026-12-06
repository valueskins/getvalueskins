import type { Express } from 'express';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { guardName } from '../../src/auth/guards.js';
import { NOW } from '../helpers/deals.js';
import { buildTestEnv } from '../testEnv.js';

/**
 * SPEC 12a and CLAUDE.md section 7: every owner route carries the owner guard in the route itself,
 * except the two login routes, which have the login limiter instead. This walks the routes the
 * running app registers and fails when a new `/api/owner/*` route is missing the guard, so it can
 * never ship open. The guard counts only when it is one of the route's own handlers: a plain
 * `app.use` before the router would not make a route safe to read.
 */

interface Layer {
  route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: unknown }> };
  handle: unknown & { stack?: Layer[] };
}

interface OwnerRoute {
  method: string;
  path: string;
  /** The names of the route's own handlers, in the order they run. */
  own: string[];
}

function collectRoutes(app: Express): OwnerRoute[] {
  const out: OwnerRoute[] = [];
  const walk = (stack: Layer[]): void => {
    for (const layer of stack) {
      if (layer.route) {
        for (const method of Object.keys(layer.route.methods)) {
          out.push({
            method: method.toUpperCase(),
            path: layer.route.path,
            own: layer.route.stack.map((l) => guardName(l.handle)),
          });
        }
      } else if ((layer.handle as { stack?: Layer[] }).stack) {
        walk((layer.handle as { stack: Layer[] }).stack);
      }
    }
  };
  walk((app as unknown as { router: { stack: Layer[] } }).router.stack);
  return out;
}

const LOGIN_ROUTES = ['POST /api/owner/login/code', 'POST /api/owner/login/verify'];
const USER_GUARD = /^(requireUser|requireOnboarded|requireAdmin|role:(BRAND|CREATOR))$/;

const app = createApp(buildTestEnv({ OWNER_EMAIL: 'owner@example.test' }), { now: () => NOW });
const routes = collectRoutes(app);
const key = (r: OwnerRoute) => `${r.method} ${r.path}`;
const ownerRoutes = routes.filter((r) => r.path.startsWith('/api/owner/'));

describe('the owner routes', () => {
  it('finds them, including both login routes and the downloads', () => {
    expect(ownerRoutes.length).toBeGreaterThan(15);
    for (const login of LOGIN_ROUTES) expect(ownerRoutes.map(key)).toContain(login);
    expect(ownerRoutes.map(key)).toContain('GET /api/owner/export/deals');
  });

  it('give every route except the two login routes the owner guard, in the route itself', () => {
    const open = ownerRoutes
      .filter((r) => !LOGIN_ROUTES.includes(key(r)))
      .filter((r) => !r.own.includes('requireOwner'))
      .map(key);
    expect(open).toEqual([]);
  });

  it('run the owner guard before any rate limiter, and never mix it with a user guard', () => {
    for (const route of ownerRoutes.filter((r) => r.own.includes('requireOwner'))) {
      const guardAt = route.own.indexOf('requireOwner');
      const firstLimiter = route.own.findIndex((n) => n.startsWith('rateLimit:'));
      if (firstLimiter !== -1) expect(guardAt, key(route)).toBeLessThan(firstLimiter);
      expect(
        route.own.filter((n) => USER_GUARD.test(n)),
        key(route),
      ).toEqual([]);
    }
  });

  it('give the login routes the login limiter and no owner guard', () => {
    for (const route of ownerRoutes.filter((r) => LOGIN_ROUTES.includes(key(r)))) {
      expect(route.own, key(route)).toContain('rateLimit:owner-login');
      expect(route.own, key(route)).not.toContain('requireOwner');
    }
  });

  it('use the owner guard on no route outside /api/owner/', () => {
    const stray = routes
      .filter((r) => !r.path.startsWith('/api/owner/'))
      .filter((r) => r.own.includes('requireOwner'))
      .map(key);
    expect(stray).toEqual([]);
  });
});
