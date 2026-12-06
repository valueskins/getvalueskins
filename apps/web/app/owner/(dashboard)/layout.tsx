import { Suspense } from 'react';
import { OwnerFrame } from '@/components/owner/OwnerFrame';

/** Every owner tab shares one frame: the session check, the sidebar and the page area (SPEC 12a). */
export default function OwnerDashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <OwnerFrame>
        <Suspense>{children}</Suspense>
      </OwnerFrame>
    </Suspense>
  );
}
