import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnerCards, OwnerMonthTable, OwnerRevenueChart } from '@/components/owner/OwnerMoney';
import { OwnerPage } from './helpers/ownerPage';
import { mockApi } from './helpers/api';
import { nav, setSearch } from './helpers/nav';
import { overviewRoutes } from './helpers/ownerOverview';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');

const SUMMARY = {
  range: { from: null, to: null },
  cards: {
    paidDeals: 4,
    dealsByKind: { PAID: 2, BARTER_LOCATION: 1, BARTER_PRODUCTS: 1 },
    totalDealValuePaise: 3_833_300,
    creatorsEarnedPaise: 3_492_800,
    revenuePaise: 300_000,
    gstPaise: 40_500,
    brandsPaidPaise: 340_500,
    averageBudgetPaise: 958_325,
    averageFeePaise: 85_125,
    cancelledAfterFeeCount: 1,
    razorpayFeesPaise: 8_339,
    netPaise: 291_661,
  },
  months: [
    {
      month: '2026-09',
      paidDeals: 1,
      totalDealValuePaise: 2_000_000,
      creatorsEarnedPaise: 1_911_500,
      revenuePaise: 75_000,
      gstPaise: 13_500,
      razorpayFeesPaise: 2_100,
      netPaise: 72_900,
    },
    {
      month: '2026-10',
      paidDeals: 3,
      totalDealValuePaise: 1_833_300,
      creatorsEarnedPaise: 1_581_300,
      revenuePaise: 225_000,
      gstPaise: 27_000,
      razorpayFeesPaise: 6_239,
      netPaise: 218_761,
    },
  ],
};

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

describe('the money cards and the months (shown on the Money tab from step 5)', () => {
  it('say Razorpay data could not be loaded, never ₹0.00, when the fees are missing', () => {
    const cards = { ...SUMMARY.cards, razorpayFeesPaise: null, netPaise: null };
    const months = SUMMARY.months.map((m) => ({ ...m, razorpayFeesPaise: null, netPaise: null }));
    renderWithProviders(
      <>
        <OwnerCards cards={cards} />
        <OwnerMonthTable months={months} />
      </>,
    );
    const grid = screen.getByText('Deals with fee paid', { selector: 'dt' }).closest('dl')!;
    const card = (label: string) => within(grid).getByText(label).closest('.owner-card')!;
    expect(card('Razorpay fees')).toHaveTextContent('Razorpay data could not be loaded');
    expect(card('Net to ValueSkins')).toHaveTextContent('Razorpay data could not be loaded');
    expect(card('Razorpay fees')).not.toHaveTextContent('₹');
    expect(card('ValueSkins revenue')).toHaveTextContent('₹3,000.00');
    const table = within(screen.getByRole('region', { name: 'Month by month' })).getByRole('table');
    expect(within(table).getAllByText('Razorpay data could not be loaded')).toHaveLength(4);
  });

  it('show every card, the cancelled note, the months and the chart text', () => {
    renderWithProviders(
      <>
        <OwnerCards cards={SUMMARY.cards} />
        <OwnerMonthTable months={SUMMARY.months} />
        <OwnerRevenueChart months={SUMMARY.months} />
      </>,
    );
    const cards = screen.getByText('Deals with fee paid', { selector: 'dt' }).closest('dl')!;
    const card = (label: string) => within(cards).getByText(label).closest('.owner-card')!;
    expect(card('Deals with fee paid')).toHaveTextContent('4');
    expect(card('Deals with fee paid')).toHaveTextContent(
      'Normal deal 2, At a location 1, Products shipped 1',
    );
    expect(card('Total deal value')).toHaveTextContent('₹38,333.00');
    expect(card('Creators earned')).toHaveTextContent('₹34,928.00');
    expect(card('ValueSkins revenue')).toHaveTextContent('₹3,000.00');
    expect(card('GST collected')).toHaveTextContent('₹405.00');
    expect(card('Brands paid ValueSkins')).toHaveTextContent('₹3,405.00');
    expect(card('Average deal budget')).toHaveTextContent('₹9,583.25');
    expect(card('Average ValueSkins fee')).toHaveTextContent('₹851.25');
    expect(card('Razorpay fees')).toHaveTextContent('₹83.39');
    expect(card('Net to ValueSkins')).toHaveTextContent('₹2,916.61');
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
    expect(rows[1]).toHaveTextContent('₹62.39');
    expect(rows[1]).toHaveTextContent('₹2,187.61');
    expect(rows[2]).toHaveTextContent('Sep 2026');
    expect(rows[2]).toHaveTextContent('₹729.00');
    expect(rows[1]!.querySelectorAll('.money-creator')).toHaveLength(1);

    const chart = screen.getByRole('img', { name: /ValueSkins revenue by month/ });
    expect(chart).toHaveAccessibleName(
      'ValueSkins revenue by month Sep 2026: ₹750.00; Oct 2026: ₹2,250.00',
    );
    expect(chart.querySelectorAll('rect')).toHaveLength(2);
  });
});

describe('/owner range', () => {
  it('shows all time by default and asks for no dates', async () => {
    const api = mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    await screen.findByText('Completion rate', { selector: '.owner-headline-label' });
    expect(summaryQueries(api.fetchMock)).toEqual(['']);
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('reads a preset from the page URL and asks for its India Standard Time dates', async () => {
    setSearch('range=last-month');
    const api = mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    expect(
      await screen.findByText('1 to 30 Sep 2026 compared with 1 to 31 Aug 2026'),
    ).toBeInTheDocument();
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
    const api = mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    expect(
      await screen.findByText('1 Jan to 31 Mar 2026 compared with 3 Oct to 31 Dec 2025'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Custom' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('From')).toHaveValue('2026-01-01');
    await waitFor(() =>
      expect(summaryQueries(api.fetchMock)).toEqual(['?from=2026-01-01&to=2026-03-31']),
    );
  });

  it('falls back to all time for a broken URL', async () => {
    setSearch('range=custom&from=2026-02-31&to=2026-03-01');
    const api = mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    expect(
      await screen.findByText('Completion rate', { selector: '.owner-headline-label' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All time' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(summaryQueries(api.fetchMock)).toEqual(['']);
  });

  it('puts a chosen range in the page URL', async () => {
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
    fireEvent.click(await screen.findByRole('button', { name: 'This month' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner?range=this-month');
    fireEvent.click(screen.getByRole('button', { name: 'Last 90 days' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner?range=last-90-days');
    fireEvent.click(screen.getByRole('button', { name: 'All time' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner');
  });

  it('asks for both custom dates in order before applying them', async () => {
    mockApi(overviewRoutes());
    renderWithProviders(<OwnerPage tab="overview" />);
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
});
