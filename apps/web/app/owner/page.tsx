import { Suspense } from 'react';
import { OwnerHome } from '@/components/owner/OwnerHome';

/** The range is read from the page URL, so the page renders inside a Suspense boundary. */
export default function OwnerPage() {
  return (
    <Suspense>
      <OwnerHome />
    </Suspense>
  );
}
