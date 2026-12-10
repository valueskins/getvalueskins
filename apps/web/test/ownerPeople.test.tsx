import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEAL_KIND_LABELS,
  type OwnerBrandRow,
  type OwnerCreatorRow,
  type OwnerUsersSummaryResponse,
} from '@valueskins/shared';
import { groupTopCities } from '@/components/owner/ownerPeople';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, json, mockApi } from './helpers/api';
import { nav, setSearch } from './helpers/nav';
import { dealRow } from './helpers/ownerOverview';
import { OWNER_PEOPLE_EMPTY } from './helpers/ownerPeople';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');

const EMPTY_MONEY = {
  range: { from: null, to: null },
  cards: { paidDeals: 0 },
  months: [],
};
const NO_DEALS = { kind: 'ALL', items: [], nextCursor: null, total: 0 };

function summaryOf(over: {
  creators?: Partial<OwnerUsersSummaryResponse['creators']>;
  brands?: Partial<OwnerUsersSummaryResponse['brands']>;
}): OwnerUsersSummaryResponse {
  return {
    range: { from: null, to: null },
    creators: {
      total: 12,
      deleted: 2,
      onboarded: 10,
      emailVerified: 11,
      active7Days: 5,
      active30Days: 8,
      upiSaved: 9,
      byCity: [
        { label: 'Pune', count: 7 },
        { label: 'Other cities', count: 3 },
        { label: 'Not given', count: 2 },
      ],
      byGender: [
        { label: 'Female', count: 12 },
        { label: 'Not given', count: 0 },
      ],
      byAge: [
        { label: '18 to 24', count: 4 },
        { label: 'Not given', count: 8 },
      ],
      byFollowers: [
        { label: 'Under 10,000', count: 6 },
        { label: 'Not known', count: 6 },
      ],
      ...over.creators,
    },
    brands: {
      total: 4,
      deleted: 1,
      onboarded: 3,
      emailVerified: 3,
      active7Days: 2,
      active30Days: 3,
      billingAdded: 3,
      gstinAdded: 1,
      postedDeal: 2,
      byBillingState: [
        { label: 'Karnataka', count: 2 },
        { label: 'No billing yet', count: 1 },
      ],
      ...over.brands,
    },
    months: [
      { month: '2026-09', creators: 5, brands: 1 },
      { month: '2026-10', creators: 7, brands: 3 },
    ],
    series: {
      bucket: 'month',
      points: [
        { start: '2026-09', creators: 5, brands: 1 },
        { start: '2026-10', creators: 7, brands: 3 },
      ],
    },
  };
}

const SUMMARY = summaryOf({});

const CREATOR: OwnerCreatorRow = {
  id: '0190a1b2-0000-7000-8000-0000000000c1',
  username: 'testcreator',
  name: 'Test Creator',
  email: 'creator@example.test',
  emailVerified: true,
  city: 'Pune',
  age: 27,
  gender: 'PREFER_NOT_TO_SAY',
  followers: 12_345,
  accountType: 'MEDIA_CREATOR',
  joinedAt: '2026-09-28T05:00:00.000Z',
  onboarded: true,
  lastActiveAt: null,
  upiSaved: true,
  applicationsSent: 4,
  dealsConfirmed: 3,
  dealsCompleted: 1,
  totalEarnedPaise: 925_000,
  amountOwedPaise: 647_500,
};

const BRAND: OwnerBrandRow = {
  id: '0190a1b2-0000-7000-8000-0000000000b1',
  username: 'testbrand',
  name: 'Test Brand',
  email: null,
  emailVerified: false,
  billingName: 'Test Brand Private Limited',
  billingState: 'Karnataka',
  gstin: '29ABCDE1234F1Z5',
  website: 'https://brand.example',
  joinedAt: '2026-09-20T05:00:00.000Z',
  onboarded: false,
  lastActiveAt: '2026-10-08T05:00:00.000Z',
  dealsPosted: 4,
  dealsFeePaid: 3,
  dealsCompleted: 1,
  dealsCancelled: 1,
  totalSpendPaise: 3_000_000,
  feesPaidPaise: 265_500,
};

const list = <T,>(items: T[], nextCursor: string | null = null) => ({
  kind: 'ALL',
  items,
  nextCursor,
  total: items.length,
});

type Api = ReturnType<typeof mockApi>;

function mock(over: Record<string, unknown> = {}) {
  return mockApi({
    'GET /owner/me': { ok: true },
    ...OWNER_PEOPLE_EMPTY,
    'GET /owner/users/summary': SUMMARY,
    'GET /owner/summary': EMPTY_MONEY,
    'GET /owner/deals': NO_DEALS,
    'GET /owner/settlements': { settlements: [] },
    ...over,
  });
}

/** The query string of every request to one route, in order. */
function queries(fetchMock: Api['fetchMock'], path: string): string[] {
  return fetchMock.mock.calls
    .map(([input]) => new URL(String(input), 'http://localhost'))
    .filter((url) => url.pathname.endsWith(path))
    .map((url) => url.search);
}

/**
 * A handler that answers by the query string of the request being made: the mock runs the handler
 * inside the fetch call, so the newest recorded call is this one.
 */
function byQuery(api: () => Api, answers: Record<string, unknown>) {
  return () => {
    const last = api().fetchMock.mock.calls.at(-1)!;
    const search = new URL(String(last[0]), 'http://localhost').search;
    return json(200, answers[search] ?? answers['*']);
  };
}

/** A headline card, by the label of its information button. */
function card(label: string): HTMLElement {
  return screen.getByRole('button', { name: `About ${label}` }).closest('.owner-headline')!;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the Creators tab cards', () => {
  it('shows everyone now, the new creators against the period before, and the rest of the range', async () => {
    setSearch('range=last-month');
    const api: Api = mock({
      'GET /owner/users/summary': byQuery(() => api, {
        '': summaryOf({ creators: { total: 40 } }),
        '?from=2026-09-01&to=2026-09-30': SUMMARY,
        '?from=2026-08-01&to=2026-08-31': summaryOf({ creators: { total: 6 } }),
      }),
    });
    renderWithProviders(<OwnerPage tab="creators" />);
    await waitFor(() => expect(card('Creators')).toHaveTextContent('40'));
    await waitFor(() => expect(card('New in range')).toHaveTextContent('100%'));
    expect(card('New in range')).toHaveTextContent('12');
    expect(card('Finished onboarding')).toHaveTextContent('10');
    expect(card('Finished onboarding')).toHaveTextContent('11 verified their email');
    expect(card('UPI saved')).toHaveTextContent('9');
    expect(card('Active in the last 30 days')).toHaveTextContent('8');
    expect(card('Active in the last 30 days')).toHaveTextContent('5 in the last 7 days');
    // Everyone right now has no change line.
    expect(card('Creators')).not.toHaveTextContent('No earlier data');

    expect(new Set(queries(api.fetchMock, '/owner/users/summary'))).toEqual(
      new Set(['?from=2026-09-01&to=2026-09-30', '', '?from=2026-08-01&to=2026-08-31']),
    );
  });

  it('says "All deal types" in the information button of each card', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="creators" />);
    for (const label of ['Creators', 'New in range', 'UPI saved']) {
      const tip = await screen.findByRole('button', { name: `About ${label}` });
      fireEvent.focus(tip);
      expect(await within(card(label)).findByRole('tooltip')).toHaveTextContent('All deal types');
      fireEvent.blur(tip);
    }
  });

  it('never sends the deal type with the sign-up numbers, while the table follows it', async () => {
    setSearch('range=last-month&kind=BARTER_PRODUCTS');
    const api = mock({ 'GET /owner/creators': list([CREATOR]) });
    renderWithProviders(<OwnerPage tab="creators" />);
    await screen.findByRole('table', { name: 'Every creator' });
    await waitFor(() => expect(queries(api.fetchMock, '/owner/users/summary').length).toBe(3));
    for (const q of queries(api.fetchMock, '/owner/users/summary')) expect(q).not.toContain('kind');
    for (const q of queries(api.fetchMock, '/owner/creators')) {
      expect(q).toContain('kind=BARTER_PRODUCTS');
    }
  });
});

describe('the Creators tab charts', () => {
  it('draws the sign-ups of each period, with the same numbers as text', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="creators" />);
    const table = await screen.findByRole('table', { name: 'Sign-ups over the range' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Sep 2026');
    expect(rows[1]).toHaveTextContent('5');
    expect(rows[2]).toHaveTextContent('Oct 2026');
    expect(rows[2]).toHaveTextContent('7');
  });

  it('groups every city after the top 8 as Other, and keeps Not given apart', () => {
    const cities = Array.from({ length: 10 }, (_, i) => ({
      label: `City ${i + 1}`,
      count: 20 - i,
    }));
    const grouped = groupTopCities(
      [{ label: 'Other cities', count: 4 }, { label: 'Not given', count: 3 }, ...cities.reverse()],
      8,
    );
    expect(grouped.map((i) => i.label)).toEqual([
      'City 1',
      'City 2',
      'City 3',
      'City 4',
      'City 5',
      'City 6',
      'City 7',
      'City 8',
      'Other',
      'Not given',
    ]);
    // City 9 (12) and City 10 (11) join the API's other cities (4).
    expect(grouped.at(-2)).toEqual({ label: 'Other', count: 27 });
    expect(grouped.at(-1)).toEqual({ label: 'Not given', count: 3 });
    expect(groupTopCities([{ label: 'Pune', count: 2 }], 8)).toEqual([{ label: 'Pune', count: 2 }]);
  });

  it('shows the city, gender, age and follower breakdowns, with Other for the other cities', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="creators" />);
    const city = await screen.findByRole('table', { name: 'City' });
    expect(within(city).getByText('Other').closest('tr')).toHaveTextContent('3');
    expect(within(city).getByText('Not given').closest('tr')).toHaveTextContent('2');
    expect(within(city).queryByText('Other cities')).toBeNull();
    for (const name of ['Gender', 'Age band', 'Follower band']) {
      expect(screen.getByRole('table', { name })).toBeInTheDocument();
    }
  });
});

describe('the creator table', () => {
  it('has the 7 columns, the creator dot on the money, and no UPI ID', async () => {
    mock({ 'GET /owner/creators': list([CREATOR]) });
    renderWithProviders(<OwnerPage tab="creators" />);
    const table = await screen.findByRole('table', { name: 'Every creator' });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent?.replace(/[↑↓]/g, '').trim());
    expect(headers).toEqual([
      'Creator',
      'City',
      'Followers',
      'Deals completed',
      'Earned',
      'Still owed',
      'Last active',
    ]);
    const cell = (label: string) => table.querySelector(`td[data-label="${label}"]`)!;
    expect(cell('Creator')).toHaveTextContent('@testcreator');
    expect(cell('Creator')).toHaveTextContent('Test Creator');
    expect(cell('City')).toHaveTextContent('Pune');
    expect(cell('Followers')).toHaveTextContent('12,345');
    expect(cell('Deals completed')).toHaveTextContent('1');
    expect(cell('Earned')).toHaveTextContent('₹9,250.00');
    expect(cell('Earned').querySelector('.money-creator.owner-creator-dot')).not.toBeNull();
    expect(cell('Still owed')).toHaveTextContent('₹6,475.00');
    expect(cell('Last active')).toHaveTextContent('Never');
    expect(table).not.toHaveTextContent('@okaxis');
  });

  it('ranks by earned or deals completed through the page URL, and back to newest', async () => {
    setSearch('range=last-month');
    mock({ 'GET /owner/creators': list([CREATOR]) });
    const view = renderWithProviders(<OwnerPage tab="creators" />);
    const table = await screen.findByRole('table', { name: 'Every creator' });
    // Only the ranking columns sort: they rank everyone, not the page shown.
    expect(within(table).queryByRole('button', { name: 'City' })).toBeNull();
    fireEvent.click(within(table).getByRole('button', { name: 'Earned' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner/creators?range=last-month&csort=earned');
    fireEvent.click(within(table).getByRole('button', { name: 'Deals completed' }));
    expect(nav.replace).toHaveBeenLastCalledWith(
      '/owner/creators?range=last-month&csort=completed',
    );
    view.unmount();

    setSearch('range=last-month&csort=earned');
    const api = mock({ 'GET /owner/creators': list([CREATOR]) });
    renderWithProviders(<OwnerPage tab="creators" />);
    const sorted = await screen.findByRole('table', { name: 'Every creator' });
    expect(queries(api.fetchMock, '/owner/creators')).toEqual([
      '?from=2026-09-01&to=2026-09-30&sort=earned',
    ]);
    expect(within(sorted).getByRole('columnheader', { name: /Earned/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    fireEvent.click(within(sorted).getByRole('button', { name: /Earned/ }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner/creators?range=last-month');
  });

  it('keeps the sort out of the CSV file', async () => {
    setSearch('csort=earned&cq=test');
    const api = mock({ 'GET /owner/creators': list([CREATOR]) });
    renderWithProviders(<OwnerPage tab="creators" />);
    fireEvent.click(await screen.findByRole('button', { name: /Download CSV/ }));
    await waitFor(() => expect(queries(api.fetchMock, '/owner/export/creators')).toHaveLength(1));
    const asked = new URLSearchParams(queries(api.fetchMock, '/owner/export/creators')[0]);
    expect(asked.get('q')).toBe('test');
    expect(asked.has('sort')).toBe(false);
  });

  it('puts the search, city and onboarding filter in the page URL and sends them', async () => {
    setSearch('range=last-month');
    mock({ 'GET /owner/creators': list([CREATOR]) });
    renderWithProviders(<OwnerPage tab="creators" />);
    await screen.findByRole('table', { name: 'Every creator' });

    fireEvent.change(screen.getByLabelText('Onboarding'), { target: { value: 'false' } });
    expect(nav.replace).toHaveBeenLastCalledWith(
      '/owner/creators?range=last-month&onboarded=false',
    );
    fireEvent.change(screen.getByLabelText('Search creators'), {
      target: { value: ' @TestCreator ' },
    });
    await waitFor(() =>
      expect(nav.replace).toHaveBeenLastCalledWith(
        '/owner/creators?range=last-month&cq=TestCreator',
      ),
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'City' }), {
      target: { value: ' Pune ' },
    });
    await waitFor(() =>
      expect(nav.replace).toHaveBeenLastCalledWith('/owner/creators?range=last-month&city=Pune'),
    );
  });

  it('reads the filters from the page URL', async () => {
    setSearch('cq=test&city=Pune&onboarded=true');
    const api = mock({ 'GET /owner/creators': list([CREATOR]) });
    renderWithProviders(<OwnerPage tab="creators" />);
    await screen.findByRole('table', { name: 'Every creator' });
    expect(queries(api.fetchMock, '/owner/creators')).toEqual(['?q=test&city=Pune&onboarded=true']);
    expect(screen.getByLabelText('Search creators')).toHaveValue('test');
    expect(screen.getByRole('textbox', { name: 'City' })).toHaveValue('Pune');
  });

  it('pages with Next and Previous over the cursor', async () => {
    const second = { ...CREATOR, id: 'second', username: 'secondcreator' };
    const api: Api = mock({
      'GET /owner/creators': () => {
        const last = queries(api.fetchMock, '/owner/creators').at(-1) ?? '';
        return json(
          200,
          last.includes('cursor=abc')
            ? { kind: 'ALL', items: [second], nextCursor: null, total: 2 }
            : { kind: 'ALL', items: [CREATOR], nextCursor: 'abc', total: 2 },
        );
      },
    });
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByRole('table', { name: 'Every creator' })).toHaveTextContent(
      '@testcreator',
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Next' })[0]!);
    await waitFor(() =>
      expect(screen.getByRole('table', { name: 'Every creator' })).toHaveTextContent(
        '@secondcreator',
      ),
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Previous' })[0]!);
    await waitFor(() =>
      expect(screen.getByRole('table', { name: 'Every creator' })).toHaveTextContent(
        '@testcreator',
      ),
    );
  });

  it('says when there are none, and when the filters match none', async () => {
    mock();
    const view = renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByText('No creators in this range yet')).toBeInTheDocument();
    view.unmount();
    setSearch('cq=nobody');
    mock();
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByText('No creators match these filters')).toBeInTheDocument();
  });

  it('shows a load error, and a placeholder while loading', async () => {
    mock({ 'GET /owner/creators': apiError(500, 'INTERNAL', 'Failed') });
    const view = renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByText('We could not load the creators')).toBeInTheDocument();
    view.unmount();
    mock({ 'GET /owner/creators': () => new Promise<Response>(() => {}) });
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByLabelText('Loading the creators')).toBeInTheDocument();
  });

  it('shows the deleted accounts as one grey line under the table, and nothing when none', async () => {
    mock({ 'GET /owner/creators': list([CREATOR]) });
    const view = renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByText('2 deleted accounts')).toHaveClass('owner-deleted-line');
    view.unmount();
    mock({ 'GET /owner/users/summary': summaryOf({ creators: { deleted: 0 } }) });
    renderWithProviders(<OwnerPage tab="creators" />);
    await screen.findByText('No creators in this range yet');
    expect(screen.queryByText(/deleted account/)).toBeNull();
  });
});

describe('the creator drawer', () => {
  it('shows everything the old table showed, and the creator deals with their type', async () => {
    setSearch('range=last-month&kind=BARTER_PRODUCTS');
    const deal = dealRow({
      id: 'd-1',
      shortId: 'VSDEAL01',
      title: 'Lip balm reel',
      kind: 'BARTER_PRODUCTS',
    });
    const api = mock({
      'GET /owner/creators': list([CREATOR]),
      'GET /owner/deals': { kind: 'BARTER_PRODUCTS', items: [deal], nextCursor: null, total: 1 },
    });
    renderWithProviders(<OwnerPage tab="creators" />);
    fireEvent.click(await screen.findByRole('row', { name: 'Open creator @testcreator' }));
    const drawer = await screen.findByRole('dialog', { name: '@testcreator' });
    // The groups sit straight under the drawer title (an h2), so they are h3: no level is skipped.
    expect(
      within(drawer)
        .getAllByRole('heading')
        .map((h) => h.tagName),
    ).toEqual(['H2', 'H3', 'H3', 'H3', 'H3', 'H3']);
    const fact = (term: string) =>
      within(drawer).getByText(term, { selector: 'dt' }).nextElementSibling!;
    expect(fact('Email')).toHaveTextContent('creator@example.test');
    expect(fact('Email verified')).toHaveTextContent('Yes');
    expect(fact('Age')).toHaveTextContent('27');
    expect(fact('Gender')).toHaveTextContent('Prefer not to say');
    expect(fact('Account type')).toHaveTextContent('Creator');
    expect(fact('Joined')).toHaveTextContent('28 Sep 2026');
    expect(fact('Onboarding')).toHaveTextContent('Finished');
    expect(fact('UPI ID saved')).toHaveTextContent('Yes');
    expect(fact('Applications sent')).toHaveTextContent('4');
    expect(fact('Deals confirmed')).toHaveTextContent('3');

    const link = await within(drawer).findByRole('link', { name: /Lip balm reel/ });
    expect(link.getAttribute('href')).toMatch(/^\/owner\/deals\/d-1\?/);
    expect(link.getAttribute('href')).toContain('kind=BARTER_PRODUCTS');
    expect(link).toHaveTextContent(DEAL_KIND_LABELS.BARTER_PRODUCTS);

    // Every date and the deal type of the top bar, only this creator, hidden deals left out.
    const asked = queries(api.fetchMock, '/owner/deals').map((q) => new URLSearchParams(q));
    expect(asked).toHaveLength(1);
    expect(asked[0]!.get('creatorId')).toBe(CREATOR.id);
    expect(asked[0]!.get('kind')).toBe('BARTER_PRODUCTS');
    expect(asked[0]!.has('from')).toBe(false);
    expect(asked[0]!.has('showHidden')).toBe(false);

    // Never a UPI ID, an address or a phone number.
    expect(drawer).not.toHaveTextContent('@okaxis');
    expect(drawer).not.toHaveTextContent(/address|phone|mobile/i);

    fireEvent.click(within(drawer).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the Brands tab', () => {
  it('shows the five cards, with posted at least one deal of every deal type', async () => {
    setSearch('range=last-month');
    const api: Api = mock({
      'GET /owner/users/summary': byQuery(() => api, {
        '': summaryOf({ brands: { total: 30 } }),
        '?from=2026-09-01&to=2026-09-30': SUMMARY,
        '?from=2026-08-01&to=2026-08-31': summaryOf({ brands: { total: 8 } }),
      }),
    });
    renderWithProviders(<OwnerPage tab="brands" />);
    await waitFor(() => expect(card('Brands')).toHaveTextContent('30'));
    await waitFor(() => expect(card('New in range')).toHaveTextContent('50%'));
    expect(card('New in range')).toHaveTextContent('4');
    expect(card('Finished onboarding')).toHaveTextContent('3');
    expect(card('Finished onboarding')).toHaveTextContent('3 with billing details, 1 with a GSTIN');
    expect(card('Posted at least one deal')).toHaveTextContent('2');
    expect(card('Active in the last 30 days')).toHaveTextContent('3');
    fireEvent.focus(screen.getByRole('button', { name: 'About Posted at least one deal' }));
    expect(await within(card('Posted at least one deal')).findByRole('tooltip')).toHaveTextContent(
      'All deal types',
    );
    const signups = screen.getByRole('table', { name: 'Sign-ups over the range' });
    expect(within(signups).getAllByRole('row')[2]).toHaveTextContent('3');
  });

  it('has the 7 columns of the brand table', async () => {
    mock({ 'GET /owner/brands': list([BRAND]) });
    renderWithProviders(<OwnerPage tab="brands" />);
    const table = await screen.findByRole('table', { name: 'Every brand' });
    const cell = (label: string) => table.querySelector(`td[data-label="${label}"]`)!;
    expect(cell('Brand')).toHaveTextContent('@testbrand');
    expect(cell('Brand')).toHaveTextContent('Test Brand Private Limited');
    expect(cell('Billing state')).toHaveTextContent('Karnataka');
    expect(cell('Deals posted')).toHaveTextContent('4');
    expect(cell('Deals completed')).toHaveTextContent('1');
    expect(cell('Total spend')).toHaveTextContent('₹30,000.00');
    expect(cell('ValueSkins fees')).toHaveTextContent('₹2,655.00');
    expect(cell('Last active')).toHaveTextContent('8 Oct 2026');
    expect(table.querySelectorAll('th[scope="col"]')).toHaveLength(7);
  });

  it('ranks by total spend through the page URL', async () => {
    mock({ 'GET /owner/brands': list([BRAND]) });
    const view = renderWithProviders(<OwnerPage tab="brands" />);
    const table = await screen.findByRole('table', { name: 'Every brand' });
    fireEvent.click(within(table).getByRole('button', { name: 'Total spend' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner/brands?bsort=spend');
    view.unmount();

    setSearch('bsort=spend&kind=PAID');
    const api = mock({ 'GET /owner/brands': list([BRAND]) });
    renderWithProviders(<OwnerPage tab="brands" />);
    await screen.findByRole('table', { name: 'Every brand' });
    expect(queries(api.fetchMock, '/owner/brands')).toEqual(['?kind=PAID&sort=spend']);
  });

  it('puts the search in the page URL and sends it', async () => {
    setSearch('bq=pvt');
    const api = mock({ 'GET /owner/brands': list([BRAND]) });
    renderWithProviders(<OwnerPage tab="brands" />);
    await screen.findByRole('table', { name: 'Every brand' });
    expect(queries(api.fetchMock, '/owner/brands')).toEqual(['?q=pvt']);
    fireEvent.change(screen.getByLabelText('Search brands'), { target: { value: '@spender' } });
    await waitFor(() => expect(nav.replace).toHaveBeenLastCalledWith('/owner/brands?bq=spender'));
  });

  it('opens the brand drawer with everything the old table showed and the brand deals', async () => {
    const deal = dealRow({
      id: 'd-2',
      shortId: 'VSDEAL02',
      title: 'Cafe visit',
      kind: 'BARTER_LOCATION',
    });
    const api = mock({
      'GET /owner/brands': list([BRAND]),
      'GET /owner/deals': { kind: 'ALL', items: [deal], nextCursor: null, total: 1 },
    });
    renderWithProviders(<OwnerPage tab="brands" />);
    fireEvent.click(await screen.findByRole('row', { name: 'Open brand @testbrand' }));
    const drawer = await screen.findByRole('dialog', { name: '@testbrand' });
    expect(
      within(drawer)
        .getAllByRole('heading')
        .map((h) => h.tagName),
    ).toEqual(['H2', 'H3', 'H3', 'H3', 'H3', 'H3']);
    const fact = (term: string) =>
      within(drawer).getByText(term, { selector: 'dt' }).nextElementSibling!;
    expect(fact('Name')).toHaveTextContent('Test Brand');
    expect(fact('Email')).toHaveTextContent('No email');
    expect(fact('Email verified')).toHaveTextContent('No');
    expect(fact('GSTIN')).toHaveTextContent('29ABCDE1234F1Z5');
    expect(fact('Website')).toHaveTextContent('https://brand.example');
    expect(fact('Joined')).toHaveTextContent('20 Sep 2026');
    expect(fact('Onboarding')).toHaveTextContent('Not finished');
    expect(fact('Fee paid')).toHaveTextContent('3');
    expect(fact('Cancelled')).toHaveTextContent('1');
    const link = await within(drawer).findByRole('link', { name: /Cafe visit/ });
    expect(link).toHaveTextContent(DEAL_KIND_LABELS.BARTER_LOCATION);
    expect(queries(api.fetchMock, '/owner/deals')).toEqual([`?brandId=${BRAND.id}`]);
    expect(drawer).not.toHaveTextContent(/address|phone|mobile/i);
  });

  it('shows the deleted brand accounts as one grey line', async () => {
    mock({ 'GET /owner/brands': list([BRAND]) });
    renderWithProviders(<OwnerPage tab="brands" />);
    expect(await screen.findByText('1 deleted account')).toHaveClass('owner-deleted-line');
  });

  it('shows a load error with Try again', async () => {
    mock({ 'GET /owner/brands': apiError(500, 'INTERNAL', 'Failed') });
    renderWithProviders(<OwnerPage tab="brands" />);
    expect(await screen.findByText('We could not load the brands')).toBeInTheDocument();
  });
});
