'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  OWNER_LOGIN_CODE_SENT,
  ownerLoginCodeSchema,
  ownerLoginVerifySchema,
  type OwnerOkResponse,
} from '@valueskins/shared';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/errors';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { describedBy, Field, Input } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { OwnerHeader } from './OwnerHeader';
import { ownerSessionKey, useOwnerSession } from './useOwnerSession';

const TOO_MANY = 'Too many tries. Wait a while, then try again.';

/**
 * /owner/login (SPEC 12a): an address, then the 6-digit code emailed to it. The API answers the
 * same for every address, so this page never says whether the address is the owner's.
 */
export function OwnerLogin() {
  const session = useOwnerSession();
  const router = useRouter();
  const client = useQueryClient();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [message, setMessage] = useState(OWNER_LOGIN_CODE_SENT);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const codeField = useRef<HTMLInputElement>(null);

  // The code form replaces the address form: put the cursor in its field.
  useEffect(() => {
    if (sentTo) codeField.current?.focus();
  }, [sentTo]);

  const loggedIn = session.data === true;
  useEffect(() => {
    if (loggedIn) router.replace('/owner');
  }, [loggedIn, router]);

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    const parsed = ownerLoginCodeSchema.safeParse({ email });
    if (!parsed.success) {
      setError('Enter an email address like name@example.com.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<OwnerOkResponse>('POST', '/owner/login/code', parsed.data);
      setMessage(res.message ?? OWNER_LOGIN_CODE_SENT);
      setSentTo(parsed.data.email);
    } catch (err) {
      setError(errorText(err, { RATE_LIMITED: TOO_MANY }));
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    const parsed = ownerLoginVerifySchema.safeParse({ email: sentTo, code: code.trim() });
    if (!parsed.success) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api<OwnerOkResponse>('POST', '/owner/login/verify', parsed.data);
      client.setQueryData(ownerSessionKey, true);
      router.replace('/owner');
    } catch (err) {
      setError(
        errorText(err, {
          INVALID_CODE: 'That code is incorrect or has expired. Ask for a new one.',
          RATE_LIMITED: TOO_MANY,
        }),
      );
      setBusy(false);
    }
  }

  return (
    <>
      <OwnerHeader />
      <main
        id="main"
        className="mx-auto flex max-w-[520px] flex-col gap-6 px-4 pb-[88px] pt-10 md:pt-16"
      >
        <div className="flex flex-col gap-2">
          <h1 className="hm-h2">ValueSkins owner</h1>
          <p className="hm-small">Log in with a code sent to the owner email address.</p>
        </div>
        {session.isPending || loggedIn ? (
          <div
            className="card flex flex-col gap-4 p-5 md:p-6"
            role="status"
            aria-busy="true"
            aria-label="Loading"
          >
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-11 w-32" />
          </div>
        ) : sentTo === null ? (
          <form className="card flex flex-col gap-5 p-5 md:p-6" onSubmit={sendCode} noValidate>
            <Field id="owner-email" label="Email" error={error} announce>
              <Input
                id="owner-email"
                type="email"
                autoComplete="email"
                value={email}
                invalid={Boolean(error)}
                aria-describedby={describedBy('owner-email', null, error)}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <div>
              <Button type="submit" loading={busy}>
                Send code
              </Button>
            </div>
          </form>
        ) : (
          <form className="card flex flex-col gap-5 p-5 md:p-6" onSubmit={verify} noValidate>
            <Callout tone="info" role="status">
              <p>{message} It works for 10 minutes.</p>
            </Callout>
            <Field id="owner-code" label="Code" error={error} announce>
              <Input
                ref={codeField}
                id="owner-code"
                mono
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                invalid={Boolean(error)}
                aria-describedby={describedBy('owner-code', null, error)}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" loading={busy}>
                Log in
              </Button>
              <Button
                variant="text"
                onClick={() => {
                  setSentTo(null);
                  setCode('');
                  setError(null);
                }}
              >
                Use a different email
              </Button>
            </div>
          </form>
        )}
      </main>
    </>
  );
}
