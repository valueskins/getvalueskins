'use client';

import { Suspense } from 'react';
import { RolePage } from '@/components/shell/RolePage';
import { NewDealPage } from '@/components/brand/NewDealPage';
import { PageSkeleton } from '@/components/ui/Skeleton';

export default function Page() {
  return (
    <RolePage role="BRAND">
      <Suspense fallback={<PageSkeleton />}>
        <NewDealPage />
      </Suspense>
    </RolePage>
  );
}
