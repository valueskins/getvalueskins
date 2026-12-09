import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnerPage, type OwnerTabName } from './helpers/ownerPage';
import { mockApi } from './helpers/api';
import { nav, setSearch } from './helpers/nav';
import { EMPTY_HEALTH, overviewRoutes } from './helpers/ownerOverview';
import { OWNER_PEOPLE_EMPTY } from './helpers/ownerPeople';
import { renderWithProviders } from './helpers/render';
import {
  OWNER_KIND_CHOICES,
  ownerComparisonText,
  ownerTabHref,
  readOwnerKind,
  readOwnerRange,
} from '@/components/owner/ownerRange';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const group = () => screen.getByRole('group', { name: 'Deal type' });

/** The owner API paths a tab asked for, with their query strings. Unknown routes answer 404. */
async function requestsOf(
  tab: OwnerTabName,
  expected: readonly string[],
): Promise<Map<string, URLSearchParams[]>> {
  const api = mockApi({ 'GET /owner/me': { ok: true } });
  const view = renderWithProviders(<OwnerPage tab={tab} />);
  const seen = () =>
    api.fetchMock.mock.calls.map(([input]) =>
      new URL(String(input), 'http://localhost').pathname.replace(/^\/api\/owner/, ''),
    );
  await waitFor(() => {
    for (const path of expected) expect(seen()).toContain(path);
  });
  const out = new Map<string, URLSearchParams[]>();
  for (const [input] of api.fetchMock.mock.calls) {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace(/^\/api\/owner/, '');
    out.set(path, [...(out.get(path) ?? []), url.searchParams]);
  }
  view.unmount();
  return out;
}

describe('the deal type in the page address', () => {
  it('reads kind from the address, and reads anything else as All', () => {
    expect(readOwnerKind(new URLSearchParams('kind=PAID'))).toBe('PAID');
    expect(readOwnerKind(new URLSearchParams('kind=BARTER_LOCATION'))).toBe('BARTER_LOCATION');
    expect(readOwnerKind(new URLSearchParams('kind=BARTER_PRODUCTS'))).toBe('BARTER_PRODUCTS');
    expect(readOwnerKind(new URLSearchParams('kind=ALL'))).toBe('ALL');
    expect(readOwnerKind(new URLSearchParams('kind=nonsense'))).toBe('ALL');
    expect(readOwnerKind(new URLSearchParams(''))).toBe('ALL');
  });

  it('is carried by every tab link, with the range', () => {
    const params = new URLSearchParams('range=last-month&kind=PAID');
    expect(ownerTabHref('/owner/money', params)).toBe('/owner/money?range=last-month&kind=PAID');
    expect(ownerTabHref('/owner', new URLSearchParams('kind=BARTER_PRODUCTS'))).toBe(
      '/owner?kind=BARTER_PRODUCTS',
    );
    expect(ownerTabHref('/owner', new URLSearchParams('range=last-month'))).toBe(
      '/owner?range=last-month',
    );
  });

  it('puts the tab links of the sidebar on the same filter', async () => {
    setSearch('range=last-month&kind=BARTER_LOCATION');
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    const sidebar = await screen.findByRole('navigation', { name: 'Owner' });
    expect(within(sidebar).getByRole('link', { name: 'Money' })).toHaveAttribute(
      'href',
      '/owner/money?range=last-month&kind=BARTER_LOCATION',
    );
    expect(within(sidebar).getByRole('link', { name: 'Health' })).toHaveAttribute(
      'href',
      '/owner/health?range=last-month&kind=BARTER_LOCATION',
    );
  });
});

describe('the deal type control', () => {
  it('has All, Normal, At a location and Products shipped, with All chosen by default', async () => {
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    await screen.findByRole('group', { name: 'Deal type' });
    expect(OWNER_KIND_CHOICES.map((c) => c.label)).toEqual([
      'All',
      'Normal',
      'At a location',
      'Products shipped',
    ]);
    const buttons = within(group()).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'All',
      'Normal',
      'At a location',
      'Products shipped',
    ]);
    expect(within(group()).getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('writes the choice to the address and keeps the range', async () => {
    setSearch('range=last-month');
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    await screen.findByRole('group', { name: 'Deal type' });
    fireEvent.click(within(group()).getByRole('button', { name: 'At a location' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner?range=last-month&kind=BARTER_LOCATION');
    fireEvent.click(within(group()).getByRole('button', { name: 'Normal' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner?range=last-month&kind=PAID');
    fireEvent.click(within(group()).getByRole('button', { name: 'Products shipped' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner?range=last-month&kind=BARTER_PRODUCTS');
  });

  it('leaves All out of the address', async () => {
    setSearch('kind=PAID');
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    await screen.findByRole('group', { name: 'Deal type' });
    expect(within(group()).getByRole('button', { name: 'Normal' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(within(group()).getByRole('button', { name: 'All' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner');
  });

  it('keeps the deal type when the range changes', async () => {
    setSearch('kind=PAID');
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    fireEvent.click(await screen.findByRole('button', { name: 'This month' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner?range=this-month&kind=PAID');
  });

  it('is a select on a phone, with the same choices and the same effect', async () => {
    setSearch('kind=BARTER_PRODUCTS');
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    const select = (await screen.findByLabelText('Deal type', {
      selector: 'select',
    })) as HTMLSelectElement;
    expect(select).toHaveValue('BARTER_PRODUCTS');
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'All',
      'Normal',
      'At a location',
      'Products shipped',
    ]);
    fireEvent.change(select, { target: { value: 'PAID' } });
    expect(nav.replace).toHaveBeenLastCalledWith('/owner?kind=PAID');
  });

  it('keeps the deals tab path when the deal drawer is open', async () => {
    nav.pathname = '/owner/deals/deal-1';
    setSearch('range=last-month');
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="deals" dealId="deal-1" />);
    await screen.findByRole('group', { name: 'Deal type' });
    fireEvent.click(within(group()).getByRole('button', { name: 'Normal' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner/deals?range=last-month&kind=PAID');
  });
});

describe('the comparison text', () => {
  it('is unchanged for All', () => {
    const choice = readOwnerRange(new URLSearchParams('range=last-month'), NOW);
    expect(ownerComparisonText(choice, 'ALL')).toBe(ownerComparisonText(choice));
    expect(ownerComparisonText(choice, 'ALL')).toBe(
      '1 to 30 Sep 2026 compared with 1 to 31 Aug 2026',
    );
    expect(ownerComparisonText(choice, 'PAID')).toBe(
      'Normal deals, 1 to 30 Sep 2026 compared with 1 to 31 Aug 2026',
    );
  });

  it('shows the deal type in front when it is not All', async () => {
    setSearch('range=last-month&kind=PAID');
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    expect(
      await screen.findByText('Normal deals, 1 to 30 Sep 2026 compared with 1 to 31 Aug 2026'),
    ).toBeInTheDocument();
  });

  it('names a barter type by its label', async () => {
    setSearch('range=last-month&kind=BARTER_LOCATION');
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    expect(
      await screen.findByText('At a location, 1 to 30 Sep 2026 compared with 1 to 31 Aug 2026'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Products shipped,/)).not.toBeInTheDocument();
  });
});

describe('every owner request carries the deal type', () => {
  const TAKES_KIND = {
    overview: ['/summary', '/attention', '/deals'],
    money: ['/in-progress', '/settlements'],
    deals: ['/deals', '/funnel'],
    creators: ['/creators', '/users/summary'],
    brands: ['/brands', '/users/summary'],
    health: ['/health'],
  } as const;
  const IGNORES_KIND = ['/settlements', '/users/summary'];

  for (const tab of Object.keys(TAKES_KIND) as OwnerTabName[]) {
    it(`on the ${tab} tab`, async () => {
      setSearch('range=last-month&kind=BARTER_LOCATION');
      const requests = await requestsOf(tab, TAKES_KIND[tab]);
      for (const path of TAKES_KIND[tab]) {
        for (const query of requests.get(path) ?? []) {
          // The settlements and the sign-up totals ignore the deal type (the API answers 400 to it).
          expect(query.has('kind'), path).toBe(!IGNORES_KIND.includes(path));
          if (!IGNORES_KIND.includes(path)) expect(query.get('kind')).toBe('BARTER_LOCATION');
        }
      }
    });

    it(`on the ${tab} tab, sends no kind for All`, async () => {
      setSearch('range=last-month');
      const requests = await requestsOf(tab, TAKES_KIND[tab]);
      for (const queries of requests.values()) {
        for (const query of queries) expect(query.has('kind')).toBe(false);
      }
    });
  }

  it('sends it with the Health requests and the Health dot of the sidebar', async () => {
    setSearch('kind=BARTER_PRODUCTS');
    const requests = await requestsOf('health', ['/health']);
    expect(requests.get('/health')!.length).toBeGreaterThan(0);
    for (const query of requests.get('/health')!) {
      expect(query.get('kind')).toBe('BARTER_PRODUCTS');
    }
  });
});

describe('the deal drawer', () => {
  it('asks for the deal without kind, because the API answers 404 to a deal of another type', async () => {
    setSearch('kind=BARTER_LOCATION');
    const api = mockApi({ 'GET /owner/me': { ok: true } });
    renderWithProviders(<OwnerPage tab="deals" dealId="deal-1" />);
    await waitFor(() =>
      expect(api.fetchMock.mock.calls.map(([i]) => String(i))).toContain('/api/owner/deals/deal-1'),
    );
    const drawer = api.fetchMock.mock.calls
      .map(([i]) => new URL(String(i), 'http://localhost'))
      .filter((u) => u.pathname === '/api/owner/deals/deal-1');
    expect(drawer.length).toBeGreaterThan(0);
    for (const url of drawer) expect(url.searchParams.has('kind')).toBe(false);
  });
});

describe('the sections that never follow the deal type', () => {
  it('say "All deal types" in a small information button', async () => {
    setSearch('kind=PAID');
    mockApi(overviewRoutes({ 'GET /owner/settlements': { settlements: [] } }));
    renderWithProviders(<OwnerPage tab="money" />);
    const heading = await screen.findByRole('heading', { name: /Settlements/ });
    const tip = within(heading).getByRole('button', { name: 'About Settlements' });
    fireEvent.focus(tip);
    expect(await within(heading).findByRole('tooltip')).toHaveTextContent('All deal types');
  });

  it('say it on the sign-up totals of the creators and brands tabs', async () => {
    setSearch('kind=PAID');
    for (const tab of ['creators', 'brands'] as const) {
      mockApi(overviewRoutes({ ...OWNER_PEOPLE_EMPTY }));
      const view = renderWithProviders(<OwnerPage tab={tab} />);
      const heading = await screen.findByRole('heading', {
        name: tab === 'creators' ? /^Creators/ : /^Brands/,
        level: 2,
      });
      const tip = within(heading).getByRole('button', { name: 'About Sign-ups and totals' });
      fireEvent.focus(tip);
      expect(await within(heading).findByRole('tooltip')).toHaveTextContent('All deal types');
      view.unmount();
    }
  });

  it('say it on the webhook events of Health', async () => {
    mockApi(overviewRoutes({ 'GET /owner/health': EMPTY_HEALTH }));
    renderWithProviders(<OwnerPage tab="health" />);
    const heading = await screen.findByRole('heading', { name: /Webhook events/ });
    expect(
      within(heading).getByRole('button', { name: /About Webhook events/ }),
    ).toBeInTheDocument();
  });
});
