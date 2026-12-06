'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api/client';
import { errorText } from '@/lib/api/errors';
import { Callout } from '@/components/ui/Callout';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { Wordmark } from '@/components/shell/Wordmark';
import { OwnerHeader } from './OwnerHeader';
import { useOwnerHealth } from './ownerApi';
import { OWNER_TABS, ownerTabHref, readOwnerRange } from './ownerRange';
import { ownerSessionKey, useOwnerSession } from './useOwnerSession';

/**
 * When an owner read answers 401, the owner session ran out while the page was open: the session
 * check then sends the owner to /owner/login.
 */
export function useOwnerSessionExpiry(error: unknown) {
  const client = useQueryClient();
  const expired = error instanceof ApiError && error.status === 401;
  useEffect(() => {
    if (expired) client.setQueryData(ownerSessionKey, false);
  }, [expired, client]);
}

/** Whether a tab is the one on screen: /owner/deals/<id> is the Deals tab. */
export function isTabCurrent(tabHref: string, pathname: string): boolean {
  if (tabHref === '/owner') return pathname === '/owner';
  return pathname === tabHref || pathname.startsWith(`${tabHref}/`);
}

/**
 * How many things on the Health tab need a look: the six numbers of platform health added up.
 * Zero draws no dot.
 */
function useHealthProblemCount(): number {
  const params = useSearchParams();
  const range = readOwnerRange(params, new Date()).range;
  const health = useOwnerHealth(range).data;
  if (!health) return 0;
  return (
    health.openDisputes.total +
    health.failedPayments.total +
    health.notReceived.total +
    health.failedEmails.total +
    health.webhooks.withError +
    health.webhooks.neverProcessed
  );
}

/**
 * The sidebar (docs/DESIGN.md section 5.13): the wordmark, the six tabs and Log out. Under 1024
 * pixels the same element is the top bar, and the menu button opens the same list.
 */
function OwnerSidebar({ busy, onLogOut }: { busy: boolean; onLogOut: () => void }) {
  const pathname = usePathname() ?? '/owner';
  const params = useSearchParams();
  const problems = useHealthProblemCount();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  return (
    <aside className="owner-side" data-open={open ? 'true' : 'false'}>
      <div className="owner-side-bar">
        <Link
          href={ownerTabHref('/owner', params)}
          className="owner-side-mark"
          aria-label="ValueSkins, Overview"
        >
          <Wordmark />
        </Link>
        <button
          type="button"
          className="owner-menu-button"
          aria-expanded={open}
          aria-controls="owner-menu"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Close' : 'Menu'}
        </button>
      </div>
      <div id="owner-menu" className="owner-side-menu">
        <nav aria-label="Owner">
          <ul className="owner-tabs">
            {OWNER_TABS.map((tab) => {
              const current = isTabCurrent(tab.href, pathname);
              return (
                <li key={tab.href}>
                  <Link
                    href={ownerTabHref(tab.href, params)}
                    className="owner-tab"
                    aria-current={current ? 'page' : undefined}
                  >
                    {tab.label}
                    {tab.href === '/owner/health' && problems > 0 ? (
                      <span className="owner-dot" role="img" aria-label={`${problems} to look at`}>
                        {problems}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <button type="button" className="owner-logout" disabled={busy} onClick={onLogOut}>
          {busy ? 'Logging out' : 'Log out'}
        </button>
      </div>
    </aside>
  );
}

/**
 * The frame of every owner tab (SPEC 12a): the sidebar and the page, only with a live owner
 * session. Without one, or once it has run out, the page goes to /owner/login.
 */
export function OwnerFrame({ children }: { children: ReactNode }) {
  const session = useOwnerSession();
  const router = useRouter();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loggedOut = session.data === false;
  useEffect(() => {
    if (loggedOut) router.replace('/owner/login');
  }, [loggedOut, router]);

  async function logOut() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/owner/logout');
      client.setQueryData(ownerSessionKey, false);
      router.replace('/owner/login');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  if (session.isError) {
    return (
      <>
        <OwnerHeader />
        <main id="main" className="owner-main">
          <LoadError
            title="We could not load the owner page"
            error={session.error}
            onRetry={() => void session.refetch()}
          />
        </main>
      </>
    );
  }

  if (session.data !== true) {
    return (
      <>
        <OwnerHeader />
        <main id="main" className="owner-main" role="status" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-10 w-64 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </main>
      </>
    );
  }

  return (
    <div className="owner-shell">
      <a href="#main" className="hm-skip">
        Skip to content
      </a>
      <OwnerSidebar busy={busy} onLogOut={() => void logOut()} />
      <main id="main" className="owner-content">
        {error ? (
          <Callout tone="error" title="We could not log you out" role="alert">
            <p>{error}</p>
          </Callout>
        ) : null}
        {children}
      </main>
    </div>
  );
}
