'use client';

import { useParams } from 'next/navigation';
import { OwnerDealPage } from '@/components/owner/OwnerDealPage';

export default function Page() {
  const params = useParams<{ id: string }>();
  return <OwnerDealPage id={params?.id ?? ''} />;
}
