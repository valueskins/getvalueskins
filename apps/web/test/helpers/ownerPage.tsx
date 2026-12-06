import OwnerDashboardLayout from '@/app/owner/(dashboard)/layout';
import {
  BrandsTab,
  CreatorsTab,
  DealsTab,
  HealthTab,
  MoneyTab,
  OverviewTab,
} from '@/components/owner/OwnerTabs';
import { nav } from './nav';

const TABS = {
  overview: { path: '/owner', Tab: OverviewTab },
  money: { path: '/owner/money', Tab: MoneyTab },
  deals: { path: '/owner/deals', Tab: DealsTab },
  creators: { path: '/owner/creators', Tab: CreatorsTab },
  brands: { path: '/owner/brands', Tab: BrandsTab },
  health: { path: '/owner/health', Tab: HealthTab },
} as const;

export type OwnerTabName = keyof typeof TABS;

/** One owner tab inside the dashboard layout, as the router would render it. */
export function OwnerPage({ tab = 'overview', dealId }: { tab?: OwnerTabName; dealId?: string }) {
  const { path, Tab } = TABS[tab];
  nav.pathname = dealId ? `${path}/${dealId}` : path;
  nav.params = dealId ? { id: [dealId] } : {};
  return (
    <OwnerDashboardLayout>
      <Tab />
    </OwnerDashboardLayout>
  );
}
