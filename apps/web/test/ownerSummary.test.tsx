import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OwnerPage from '@/app/owner/page';
import { apiError, json, mockApi } from './helpers/api';
import { nav, setSearch } from './helpers/nav';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');

const SUMMARY = {
  range: { from: null, to: null },
  cards: {
    paidDeals: 4,
    totalDealValuePaise: 3_833_300,
    creatorsEarnedPaise: 3_492_800,
    revenuePaise: 300_000,
    gstPaise: 40_500,
    brandsPaidPaise: 340_500,
    averageBudgetPaise: 958_325,
    averageFeePaise: 85_125,
    cancelledAfterFeeCount: 1,
  },
  months: [
    {
      month: '2026-09',
      paidDeals: 1,
      totalDealValuePaise: 2_000_000,
      creatorsEarnedPaise: 1_911_500,
      revenuePaise: 75_000,
      gstPaise: 13_500,
    },
    {
      month: '2026-10',
      paidDeals: 3,
      totalDealValuePaise: 1_833_300,
      creatorsEarnedPaise: 1_581_300,
      revenuePaise: 225_000,
      gstPaise: 27_000,
    },
  ],
};

const EMPTY = {
  ...SUMMARY,
  cards: Object.fromEntries(Object.keys(SUMMARY.cards).map((k) => [k, 0])),
  months: [],
};

const NO_HIDDEN = { items: [], nextCursor: null };

/** The query string of every summary request, in order. */
function summaryQueries(fetchMock: ReturnType<typeof mockApi>['fetchMock']): string[] {
  return fetchMock.mock.calls
    .map(([input]) => new URL(String(input), 'http://localhost'))
    .filter((url) => url.pathname.endsWith('/owner/summary'))
    .map((url) => url.search);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('/owner money', () => {
  it('shows all time by default, with every card, the cancelled note, the months and the chart text', async () => {
    const api = mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': SUMMARY,
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);

    expect(await screen.findByText('Paid deals', { selector: 'dt' })).toBeInTheDocument();
    expect(summaryQueries(api.fetchMock)).toEqual(['']);
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      screen.getByText('By the date the ValueSkins fee was paid. Dates in India Standard Time.'),
    ).toBeInTheDocument();

    const cards = screen.getByText('Paid deals', { selector: 'dt' }).closest('dl')!;
    const card = (label: string) => within(cards).getByText(label).closest('.owner-card')!;
    expect(card('Paid deals')).toHaveTextContent('4');
    expect(card('Total deal value')).toHaveTextContent('₹38,333.00');
    expect(card('Creators earned')).toHaveTextContent('₹34,928.00');
    expect(card('ValueSkins revenue')).toHaveTextContent('₹3,000.00');
    expect(card('GST collected')).toHaveTextContent('₹405.00');
    expect(card('Brands paid ValueSkins')).toHaveTextContent('₹3,405.00');
    expect(card('Average deal budget')).toHaveTextContent('₹9,583.25');
    expect(card('Average ValueSkins fee')).toHaveTextContent('₹851.25');
    // Lime only on what the creators earned.
    expect(card('Creators earned').querySelector('.money-creator')).not.toBeNull();
    expect(card('ValueSkins revenue').querySelector('.money-creator')).toBeNull();
    expect(cards.querySelectorAll('.money-creator')).toHaveLength(1);

    expect(
      screen.getByText(
        '1 of these deals was cancelled after the fee was paid. It still counts, because the fee is kept.',
      ),
    ).toBeInTheDocument();

    const table = within(screen.getByRole('region', { name: 'Month by month' })).getByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('Oct 2026');
    expect(rows[1]).toHaveTextContent('₹18,333.00');
    expect(rows[1]).toHaveTextContent('₹2,250.00');
    expect(rows[2]).toHaveTextContent('Sep 2026');
    expect(rows[1]!.querySelectorAll('.money-creator')).toHaveLength(1);

    const chart = screen.getByRole('img', { name: /ValueSkins revenue by month/ });
    expect(chart).toHaveAccessibleName(
      'ValueSkins revenue by month Sep 2026: ₹750.00; Oct 2026: ₹2,250.00',
    );
    expect(chart.querySelectorAll('rect')).toHaveLength(2);
  });

  it('reads a preset from the page URL and asks for its India Standard Time dates', async () => {
    setSearch('range=last-month');
    const api = mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': SUMMARY,
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);
    expect(await screen.findByText('1 Sep 2026 to 30 Sep 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last month' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() =>
      expect(summaryQueries(api.fetchMock)).toEqual(['?from=2026-09-01&to=2026-09-30']),
    );
  });

  it('reads a custom range from the page URL', async () => {
    setSearch('range=custom&from=2026-01-01&to=2026-03-31');
    const api = mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': SUMMARY,
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);
    expect(await screen.findByText('1 Jan 2026 to 31 Mar 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Custom' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('From')).toHaveValue('2026-01-01');
    await waitFor(() =>
      expect(summaryQueries(api.fetchMock)).toEqual(['?from=2026-01-01&to=2026-03-31']),
    );
  });

  it('falls back to all time for a broken URL', async () => {
    setSearch('range=custom&from=2026-02-31&to=2026-03-01');
    const api = mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': SUMMARY,
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);
    expect(await screen.findByText('Paid deals', { selector: 'dt' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(summaryQueries(api.fetchMock)).toEqual(['']);
  });

  it('puts a chosen range in the page URL', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': SUMMARY,
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'This month' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner?range=this-month');
    fireEvent.click(screen.getByRole('button', { name: 'Last 90 days' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner?range=last-90-days');
    fireEvent.click(screen.getByRole('button', { name: 'All time' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner');
  });

  it('asks for both custom dates in order before applying them', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': SUMMARY,
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Custom' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.getByText('Choose a start date and an end date.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-10-05' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-10-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(
      screen.getByText('The start date must be on or before the end date.'),
    ).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-10-08' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(nav.replace).toHaveBeenCalledWith('/owner?range=custom&from=2026-10-05&to=2026-10-08');
  });

  it('says when no fee was paid in the range', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': EMPTY,
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);
    expect(await screen.findByText('No paid deals in this range yet')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows placeholders while loading', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': () => new Promise<Response>(() => {}),
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);
    expect(await screen.findByLabelText('Loading the money numbers')).toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  it('shows a load error with Try again', async () => {
    let fail = true;
    mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': () =>
        fail ? apiError(500, 'INTERNAL', 'Something went wrong') : json(200, SUMMARY),
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);
    expect(await screen.findByText('We could not load the money numbers')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Paid deals', { selector: 'dt' })).toBeInTheDocument();
  });

  it('goes to /owner/login when the owner session runs out', async () => {
    let live = true;
    mockApi({
      'GET /owner/me': () =>
        live ? json(200, { ok: true }) : apiError(401, 'UNAUTHENTICATED', 'Owner login required'),
      'GET /owner/summary': () => {
        live = false;
        return apiError(401, 'UNAUTHENTICATED', 'Owner login required');
      },
      'GET /owner/hidden-deals': NO_HIDDEN,
    });
    renderWithProviders(<OwnerPage />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/owner/login'));
  });
});

describe('/owner hidden deals', () => {
  const HIDDEN = {
    items: [
      {
        id: '0190a1b2-0000-7000-8000-000000000001',
        shortId: 'VS7K2M9P',
        title: 'Test deal',
        brandUsername: 'testbrand',
        hiddenAt: '2026-10-08T05:00:00.000Z',
      },
    ],
    nextCursor: null,
  };

  it('lists hidden deals, and Show again brings one back into the numbers', async () => {
    let hidden = HIDDEN;
    const api = mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': SUMMARY,
      'GET /owner/hidden-deals': () => json(200, hidden),
      [`POST /owner/deals/${HIDDEN.items[0]!.id}/unhide`]: () => {
        hidden = { items: [], nextCursor: null };
        return json(200, { ok: true });
      },
    });
    renderWithProviders(<OwnerPage />);

    expect(await screen.findByText('Test deal')).toBeInTheDocument();
    expect(screen.getByText('VS7K2M9P')).toBeInTheDocument();
    expect(screen.getByText(/@testbrand/)).toBeInTheDocument();
    const before = summaryQueries(api.fetchMock).length;

    fireEvent.click(screen.getByRole('button', { name: 'Show VS7K2M9P again' }));
    expect(await screen.findByText('No hidden deals.')).toBeInTheDocument();
    expect(api.called(`POST /owner/deals/${HIDDEN.items[0]!.id}/unhide`)).toHaveLength(1);
    await waitFor(() => expect(summaryQueries(api.fetchMock).length).toBeGreaterThan(before));
  });

  it('says when Show again fails', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': SUMMARY,
      'GET /owner/hidden-deals': HIDDEN,
      [`POST /owner/deals/${HIDDEN.items[0]!.id}/unhide`]: apiError(
        500,
        'INTERNAL',
        'Something went wrong',
      ),
    });
    renderWithProviders(<OwnerPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show VS7K2M9P again' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Test deal')).toBeInTheDocument();
  });

  it('shows a load error for the hidden deals with Try again', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': SUMMARY,
      'GET /owner/hidden-deals': apiError(500, 'INTERNAL', 'Something went wrong'),
    });
    renderWithProviders(<OwnerPage />);
    expect(await screen.findByText('We could not load the hidden deals')).toBeInTheDocument();
  });
});
