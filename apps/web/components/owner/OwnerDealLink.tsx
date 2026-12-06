'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { ownerDealHref } from './ownerRange';

/** A deal's id as a link that opens its drawer on the Deals tab, keeping the range on screen. */
export function OwnerDealLink({ id, children }: { id: string; children: ReactNode }) {
  const params = useSearchParams();
  return (
    <Link href={ownerDealHref(id, params)} className="idc t-mono">
      {children}
    </Link>
  );
}
