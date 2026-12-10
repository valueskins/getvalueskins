'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { OwnerDealDetails } from './OwnerDealDrawer';
import { OwnerBrandsTab } from './OwnerBrandsTab';
import { OwnerCreatorsTab } from './OwnerCreatorsTab';
import { OwnerDealsTab } from './OwnerDealsTab';
import { OwnerHealth } from './OwnerHealth';
import { OwnerOverview } from './OwnerOverview';
import { OwnerMoneyTab } from './OwnerMoneyTab';
import { OwnerTab } from './OwnerTab';
import { DetailsDrawer } from './ui/DetailsDrawer';

/** The six tabs of /owner (SPEC 12a). Each one reads the range from the page URL. */

export function OverviewTab() {
  return <OwnerTab title="Overview">{(range) => <OwnerOverview range={range} />}</OwnerTab>;
}

export function MoneyTab() {
  return <OwnerTab title="Money">{(range) => <OwnerMoneyTab range={range} />}</OwnerTab>;
}

export function DealsTab() {
  const params = useParams<{ id?: string[] }>();
  const id = params?.id?.[0];
  const router = useRouter();
  const search = useSearchParams();
  const closeTo = () => {
    const qs = search?.toString();
    router.replace(qs ? `/owner/deals?${qs}` : '/owner/deals');
  };
  return (
    <>
      <OwnerTab title="Deals">{(range) => <OwnerDealsTab range={range} />}</OwnerTab>
      {id ? (
        <DetailsDrawer title="Deal" onClose={closeTo}>
          <OwnerDealDetails id={id} />
        </DetailsDrawer>
      ) : null}
    </>
  );
}

export function CreatorsTab() {
  return <OwnerTab title="Creators">{(range) => <OwnerCreatorsTab range={range} />}</OwnerTab>;
}

export function BrandsTab() {
  return <OwnerTab title="Brands">{(range) => <OwnerBrandsTab range={range} />}</OwnerTab>;
}

export function HealthTab() {
  return <OwnerTab title="Health">{(range) => <OwnerHealth range={range} />}</OwnerTab>;
}
