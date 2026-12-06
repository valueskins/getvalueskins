'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/api/client';
import { errorText } from '@/lib/api/errors';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { OwnerHeader } from './OwnerHeader';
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

/**
 * The frame of every owner page (SPEC 12a): the bar with Log out, and the page only with a live
 * owner session. Without one, or once it has run out, the page goes to /owner/login.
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
    <>
      <OwnerHeader
        action={
          <Button size="sm" loading={busy} onClick={() => void logOut()}>
            Log out
          </Button>
        }
      />
      <main id="main" className="owner-main">
        {error ? (
          <Callout tone="error" title="We could not log you out" role="alert">
            <p>{error}</p>
          </Callout>
        ) : null}
        {children}
      </main>
    </>
  );
}
