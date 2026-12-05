'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/errors';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { OwnerHeader } from './OwnerHeader';
import { ownerSessionKey, useOwnerSession } from './useOwnerSession';

/**
 * /owner (SPEC 12a). Only the owner session opens it: without one, or once it has run out, the
 * page goes to /owner/login. The analytics come in later steps.
 */
export function OwnerHome() {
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
        <main id="main" className="mx-auto max-w-[720px] px-4 pb-[88px] pt-10 md:pt-16">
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
        <main
          id="main"
          className="mx-auto flex max-w-[720px] flex-col gap-3 px-4 pb-[88px] pt-10 md:pt-16"
          aria-busy="true"
          aria-label="Loading"
        >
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
      <main
        id="main"
        className="mx-auto flex max-w-[720px] flex-col gap-4 px-4 pb-[88px] pt-10 md:pt-16"
      >
        <h1 className="hm-h2">ValueSkins owner</h1>
        <p className="hm-lede">Analytics coming in the next steps.</p>
        {error ? (
          <Callout tone="error" title="We could not log you out" role="alert">
            <p>{error}</p>
          </Callout>
        ) : null}
      </main>
    </>
  );
}
