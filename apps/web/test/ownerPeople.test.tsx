import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnerBrandRow, OwnerCreatorRow, OwnerUsersSummaryResponse } from '@valueskins/shared';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, mockApi } from './helpers/api';
import { nav, setSearch } from './helpers/nav';
import { OWNER_PEOPLE_EMPTY } from './helpers/ownerPeople';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');

const EMPTY_MONEY = {
  range: { from: null, to: null },
  cards: { paidDeals: 0 },
  months: [],
};
const NO_DEALS = { items: [], nextCursor: null, total: 0 };

const SUMMARY: OwnerUsersSummaryResponse = {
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
    byBillingState: [
      { label: 'Karnataka', count: 2 },
      { label: 'No billing yet', count: 1 },
    ],
  },
  months: [
    { month: '2026-09', creators: 5, brands: 1 },
    { month: '2026-10', creators: 7, brands: 3 },
  ],
};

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

function mock(over: Record<string, unknown> = {}) {
  return mockApi({
    'GET /owner/me': { ok: true },
    ...OWNER_PEOPLE_EMPTY,
    'GET /owner/summary': EMPTY_MONEY,
    'GET /owner/deals': NO_DEALS,
    'GET /owner/settlements': { settlements: [] },
    ...over,
  });
}

/** The query string of every request to one route, in order. */
function queries(fetchMock: ReturnType<typeof mockApi>['fetchMock'], path: string): string[] {
  return fetchMock.mock.calls
    .map(([input]) => new URL(String(input), 'http://localhost'))
    .filter((url) => url.pathname.endsWith(path))
    .map((url) => url.search);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('/owner creators and brands summary', () => {
  it('says the range is the sign-up date, and shows every count', async () => {
    mock({ 'GET /owner/users/summary': SUMMARY });
    renderWithProviders(<OwnerPage tab="creators" />);
    await screen.findAllByText('Finished onboarding', { selector: 'dt' });
    const section = screen.getByRole('region', { name: 'Creators' });
    expect(
      within(section).getByText(/By the date people signed up\. Dates in India Standard Time\./),
    ).toBeInTheDocument();

    const card = (label: string) =>
      within(section).getAllByText(label, { selector: 'dt' })[0]!.closest('.owner-card')!;
    expect(card('Total')).toHaveTextContent('12');
    expect(card('Finished onboarding')).toHaveTextContent('10');
    expect(card('Saved a UPI ID')).toHaveTextContent('9');
    expect(within(section).getByText('2 deleted creator accounts, not listed')).toBeInTheDocument();

    const city = within(section).getByRole('table', { name: 'City' });
    expect(within(city).getByText('Other cities').closest('tr')).toHaveTextContent('3');
  });

  it('shows the brand counts on the Brands tab', async () => {
    mock({ 'GET /owner/users/summary': SUMMARY });
    renderWithProviders(<OwnerPage tab="brands" />);
    await screen.findAllByText('Total', { selector: 'dt' });
    const section = screen.getByRole('region', { name: 'Brands' });
    const card = (label: string) =>
      within(section).getAllByText(label, { selector: 'dt' })[0]!.closest('.owner-card')!;
    expect(card('Billing details added')).toHaveTextContent('3');
    expect(card('GSTIN added')).toHaveTextContent('1');
    expect(within(section).getByText('1 deleted brand account, not listed')).toBeInTheDocument();
    expect(within(section).getByRole('table', { name: 'Billing state' })).toBeInTheDocument();
  });

  it('draws the sign-ups as a chart and a table, newest month first', async () => {
    mock({ 'GET /owner/users/summary': SUMMARY });
    renderWithProviders(<OwnerPage tab="creators" />);
    const chart = await screen.findByRole('img', { name: /Sign-ups by month/ });
    expect(chart).toHaveTextContent('Sep 2026: 5 creators, 1 brands');
    const table = screen.getByRole('region', { name: 'Sign-ups by month' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Oct 2026');
    expect(rows[1]).toHaveTextContent('7');
    expect(rows[2]).toHaveTextContent('Sep 2026');
  });

  it('sends the range from the page URL, and says when nobody signed up', async () => {
    setSearch('range=custom&from=2026-09-01&to=2026-09-30');
    const api = mock();
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByText('No sign-ups in this range yet')).toBeInTheDocument();
    expect(queries(api.fetchMock, '/owner/users/summary')).toEqual([
      '?from=2026-09-01&to=2026-09-30',
    ]);
    expect(queries(api.fetchMock, '/owner/creators')).toEqual(['?from=2026-09-01&to=2026-09-30']);
  });

  it('shows a load error with Try again', async () => {
    mock({ 'GET /owner/users/summary': apiError(500, 'INTERNAL', 'Failed') });
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(
      await screen.findByText('We could not load the creator and brand numbers'),
    ).toBeInTheDocument();
  });

  it('shows placeholders while loading', async () => {
    mock({ 'GET /owner/users/summary': () => new Promise<Response>(() => {}) });
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(
      await screen.findByLabelText('Loading the creator and brand numbers'),
    ).toBeInTheDocument();
  });
});

describe('/owner creators list', () => {
  const list = (items: OwnerCreatorRow[], nextCursor: string | null = null) => ({
    items,
    nextCursor,
    total: items.length,
  });

  it('shows every column with a label for the stacked card, and no UPI ID', async () => {
    mock({ 'GET /owner/creators': list([CREATOR]) });
    renderWithProviders(<OwnerPage tab="creators" />);
    const table = await screen.findByRole('region', { name: 'Creators table' });
    const cell = (label: string) => table.querySelector(`td[data-label="${label}"]`)!;
    expect(cell('Creator')).toHaveTextContent('@testcreator');
    expect(cell('Creator')).toHaveTextContent('Test Creator');
    expect(cell('Creator')).toHaveTextContent('creator@example.test');
    expect(cell('Creator')).toHaveTextContent('Email verified');
    expect(cell('City')).toHaveTextContent('Pune');
    expect(cell('Age')).toHaveTextContent('27');
    expect(cell('Gender')).toHaveTextContent('Prefer not to say');
    expect(cell('Followers')).toHaveTextContent('12,345');
    expect(cell('Account type')).toHaveTextContent('Creator');
    expect(cell('Joined')).toHaveTextContent('28 Sep 2026');
    expect(cell('Onboarding')).toHaveTextContent('Finished');
    expect(cell('Last active')).toHaveTextContent('Never');
    expect(cell('UPI ID saved')).toHaveTextContent('Yes');
    expect(cell('Applications sent')).toHaveTextContent('4');
    expect(cell('Deals confirmed')).toHaveTextContent('3');
    expect(cell('Deals completed')).toHaveTextContent('1');
    expect(cell('Total earned')).toHaveTextContent('₹9,250.00');
    expect(cell('Still owed')).toHaveTextContent('₹6,475.00');
    expect(table).not.toHaveTextContent('@okaxis');
  });

  it('shows what is missing in words', async () => {
    mock({
      'GET /owner/creators': list([
        {
          ...CREATOR,
          email: null,
          emailVerified: false,
          city: null,
          age: null,
          gender: null,
          followers: null,
          accountType: null,
          onboarded: false,
          upiSaved: false,
        },
      ]),
    });
    renderWithProviders(<OwnerPage tab="creators" />);
    const table = await screen.findByRole('region', { name: 'Creators table' });
    const cell = (label: string) => table.querySelector(`td[data-label="${label}"]`)!;
    expect(cell('Creator')).toHaveTextContent('No email');
    expect(cell('Creator')).toHaveTextContent('Email not verified');
    expect(cell('City')).toHaveTextContent('Not given');
    expect(cell('Followers')).toHaveTextContent('Not known');
    expect(cell('Onboarding')).toHaveTextContent('Not finished');
    expect(cell('UPI ID saved')).toHaveTextContent('No');
  });

  it('puts the search, city and onboarding filter in the page URL and sends them', async () => {
    setSearch('range=last-month');
    const api = mock({ 'GET /owner/creators': list([CREATOR]) });
    renderWithProviders(<OwnerPage tab="creators" />);
    await screen.findByRole('region', { name: 'Creators table' });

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
    fireEvent.change(screen.getByLabelText('City'), { target: { value: ' Pune ' } });
    await waitFor(() =>
      expect(nav.replace).toHaveBeenLastCalledWith('/owner/creators?range=last-month&city=Pune'),
    );
    expect(api.fetchMock).toHaveBeenCalled();
  });

  it('reads the filters from the page URL', async () => {
    setSearch('cq=test&city=Pune&onboarded=true');
    const api = mock({ 'GET /owner/creators': list([CREATOR]) });
    renderWithProviders(<OwnerPage tab="creators" />);
    await screen.findByRole('region', { name: 'Creators table' });
    expect(queries(api.fetchMock, '/owner/creators')).toEqual(['?q=test&city=Pune&onboarded=true']);
    expect(screen.getByLabelText('Search creators')).toHaveValue('test');
    expect(screen.getByLabelText('City')).toHaveValue('Pune');
  });

  it('pages with Next and Previous over the cursor', async () => {
    const second = { ...CREATOR, id: 'second', username: 'secondcreator' };
    const api = mock({
      'GET /owner/creators': (_body: unknown, _init: RequestInit) => {
        const last = queries(api.fetchMock, '/owner/creators').at(-1) ?? '';
        const body = last.includes('cursor=abc')
          ? { items: [second], nextCursor: null, total: 2 }
          : { items: [CREATOR], nextCursor: 'abc', total: 2 };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });
    renderWithProviders(<OwnerPage tab="creators" />);
    const table = await screen.findByRole('region', { name: 'Creators table' });
    expect(table).toHaveTextContent('@testcreator');
    fireEvent.click(screen.getAllByRole('button', { name: 'Next' })[0]!);
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Creators table' })).toHaveTextContent(
        '@secondcreator',
      ),
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Previous' })[0]!);
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Creators table' })).toHaveTextContent(
        '@testcreator',
      ),
    );
  });

  it('says when there are none, and when the filters match none', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByText('No creators in this range yet')).toBeInTheDocument();
  });

  it('says when the filters match none', async () => {
    setSearch('cq=nobody');
    mock();
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByText('No creators match these filters')).toBeInTheDocument();
  });

  it('shows a load error with Try again', async () => {
    mock({ 'GET /owner/creators': apiError(500, 'INTERNAL', 'Failed') });
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByText('We could not load the creators')).toBeInTheDocument();
  });

  it('shows a placeholder while loading', async () => {
    mock({ 'GET /owner/creators': () => new Promise<Response>(() => {}) });
    renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByLabelText('Loading the creators')).toBeInTheDocument();
  });
});

describe('/owner brands list', () => {
  const list = (items: OwnerBrandRow[]) => ({ items, nextCursor: null, total: items.length });

  it('shows every column with a label for the stacked card', async () => {
    mock({ 'GET /owner/brands': list([BRAND]) });
    renderWithProviders(<OwnerPage tab="brands" />);
    const table = await screen.findByRole('region', { name: 'Brands table' });
    const cell = (label: string) => table.querySelector(`td[data-label="${label}"]`)!;
    expect(cell('Brand')).toHaveTextContent('@testbrand');
    expect(cell('Brand')).toHaveTextContent('No email');
    expect(cell('Billing name')).toHaveTextContent('Test Brand Private Limited');
    expect(cell('Billing state')).toHaveTextContent('Karnataka');
    expect(cell('GSTIN')).toHaveTextContent('29ABCDE1234F1Z5');
    expect(cell('Website')).toHaveTextContent('https://brand.example');
    expect(cell('Onboarding')).toHaveTextContent('Not finished');
    expect(cell('Last active')).toHaveTextContent('8 Oct 2026');
    expect(cell('Deals posted')).toHaveTextContent('4');
    expect(cell('Fee paid')).toHaveTextContent('3');
    expect(cell('Completed')).toHaveTextContent('1');
    expect(cell('Cancelled')).toHaveTextContent('1');
    expect(cell('Total spend')).toHaveTextContent('₹30,000.00');
    expect(cell('ValueSkins fees paid')).toHaveTextContent('₹2,655.00');
  });

  it('puts the search in the page URL and sends it', async () => {
    setSearch('bq=pvt');
    const api = mock({ 'GET /owner/brands': list([BRAND]) });
    renderWithProviders(<OwnerPage tab="brands" />);
    await screen.findByRole('region', { name: 'Brands table' });
    expect(queries(api.fetchMock, '/owner/brands')).toEqual(['?q=pvt']);
    fireEvent.change(screen.getByLabelText('Search brands'), { target: { value: '@spender' } });
    await waitFor(() => expect(nav.replace).toHaveBeenLastCalledWith('/owner/brands?bq=spender'));
  });

  it('says when there are none, and shows a load error', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="brands" />);
    expect(await screen.findByText('No brands in this range yet')).toBeInTheDocument();
  });

  it('shows a load error with Try again', async () => {
    mock({ 'GET /owner/brands': apiError(500, 'INTERNAL', 'Failed') });
    renderWithProviders(<OwnerPage tab="brands" />);
    expect(await screen.findByText('We could not load the brands')).toBeInTheDocument();
  });
});
