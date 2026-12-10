import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, json, mockApi } from './helpers/api';
import { nav, setSearch } from './helpers/nav';
import {
  PERIOD,
  PREVIOUS,
  POINTS,
  attention,
  dealRow,
  emptySummary,
  overviewRoutes,
  summary,
} from './helpers/ownerOverview';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const card = (label: string) => {
  const cardEl = screen
    .getByText(label, { selector: '.owner-headline-label' })
    .closest('.owner-headline')!;
  return cardEl as HTMLElement;
};

async function overview(routes: Record<string, unknown> = {}) {
  const api = mockApi(overviewRoutes(routes));
  renderWithProviders(<OwnerPage tab="overview" />);
  await screen.findByText('Completion rate', { selector: '.owner-headline-label' });
  return api;
}

describe('the five headline cards', () => {
  it('are, in order, Net revenue, Total deal value, Deals with fee paid, Take rate and Completion rate', async () => {
    await overview();
    const labels = [...document.querySelectorAll('.owner-headline-label')].map((el) =>
      el.textContent!.replace(/i$/, ''),
    );
    expect(labels).toEqual([
      'Net revenue',
      'Total deal value',
      'Deals with fee paid',
      'Take rate',
      'Completion rate',
    ]);
    expect(document.querySelectorAll('.owner-headline')).toHaveLength(5);
  });

  it('show each value, with no description line and the definition in an information button', async () => {
    await overview();
    expect(card('Net revenue')).toHaveTextContent('₹2,916.61');
    expect(card('Total deal value')).toHaveTextContent('₹38,333.00');
    expect(card('Deals with fee paid')).toHaveTextContent('4');
    expect(card('Take rate')).toHaveTextContent('7.5%');
    expect(card('Completion rate')).toHaveTextContent('50.0%');
    for (const label of [
      'Net revenue',
      'Total deal value',
      'Deals with fee paid',
      'Take rate',
      'Completion rate',
    ]) {
      expect(
        within(card(label)).getByRole('button', { name: `About ${label}` }),
      ).toBeInTheDocument();
    }
    // The lime fill is for creator money only.
    expect(document.querySelectorAll('.owner-headline .money-creator')).toHaveLength(0);
  });

  it('show the change against the previous period', async () => {
    await overview();
    // 291,661 against 145,830 is up 100%; 4 against 2 is up 100%; 50 against 100 is down 50%.
    expect(within(card('Net revenue')).getByText('Up 100%')).toBeInTheDocument();
    expect(within(card('Deals with fee paid')).getByText('Up 100%')).toBeInTheDocument();
    expect(within(card('Completion rate')).getByText('Down 50%')).toBeInTheDocument();
    expect(within(card('Total deal value')).getByText('No change')).toBeInTheDocument();
    expect(within(card('Net revenue')).getByText('Up 100%').parentElement).toHaveClass(
      'owner-change-good',
    );
    expect(within(card('Completion rate')).getByText('Down 50%').parentElement).toHaveClass(
      'owner-change-bad',
    );
  });

  it('say "No earlier data" when there is no previous period, as for all time', async () => {
    await overview({ 'GET /owner/summary': summary({ previous: null, previousRange: null }) });
    for (const label of [
      'Net revenue',
      'Total deal value',
      'Deals with fee paid',
      'Take rate',
      'Completion rate',
    ]) {
      expect(within(card(label)).getByText('No earlier data')).toBeInTheDocument();
    }
  });

  it('draw a sparkline of the series on every card', async () => {
    await overview();
    expect(document.querySelectorAll('.owner-spark')).toHaveLength(5);
    for (const spark of document.querySelectorAll('.owner-spark')) {
      expect(spark).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('say Razorpay data could not be loaded, never ₹0.00, when the net is missing', async () => {
    await overview({
      'GET /owner/summary': summary({ current: { ...PERIOD, netRevenuePaise: null } }),
    });
    expect(card('Net revenue')).toHaveTextContent('Razorpay data could not be loaded');
    expect(card('Net revenue')).not.toHaveTextContent('₹');
    expect(card('Total deal value')).toHaveTextContent('₹38,333.00');
  });
});

describe('the deals by type line', () => {
  it('is under Deals with fee paid when the deal type is All', async () => {
    await overview();
    expect(card('Deals with fee paid')).toHaveTextContent(
      '2 normal · 1 at a location · 1 products shipped',
    );
    expect(card('Take rate')).not.toHaveTextContent('normal');
  });

  for (const kind of ['PAID', 'BARTER_LOCATION', 'BARTER_PRODUCTS'] as const) {
    it(`is left out for ${kind}`, async () => {
      setSearch(`kind=${kind}`);
      await overview({ 'GET /owner/summary': summary({ kind }) });
      expect(card('Deals with fee paid')).not.toHaveTextContent('at a location');
      expect(card('Deals with fee paid')).not.toHaveTextContent('·');
    });
  }
});

describe('the take rate card', () => {
  it('shows the normal deals rate with the all deals rate under it, for All', async () => {
    await overview();
    expect(card('Take rate')).toHaveTextContent('7.5%');
    expect(card('Take rate')).toHaveTextContent('All deals 7.8%');
  });

  it('shows the normal deals rate and the all deals line for Normal, the two being the same number', async () => {
    setSearch('kind=PAID');
    await overview({
      'GET /owner/summary': summary({
        kind: 'PAID',
        current: { ...PERIOD, takeRateAllPercent: 7.5 },
      }),
    });
    expect(card('Take rate')).toHaveTextContent('7.5%');
    expect(card('Take rate')).toHaveTextContent('All deals 7.5%');
  });

  it("shows that deal type's rate and no small text for a barter type", async () => {
    setSearch('kind=BARTER_LOCATION');
    await overview({
      'GET /owner/summary': summary({
        kind: 'BARTER_LOCATION',
        current: { ...PERIOD, takeRatePercent: null, takeRateAllPercent: 91.3 },
        previous: { ...PREVIOUS, takeRatePercent: null, takeRateAllPercent: 80 },
      }),
    });
    expect(card('Take rate')).toHaveTextContent('91.3%');
    expect(card('Take rate')).not.toHaveTextContent('All deals');
    expect(card('Take rate')).not.toHaveTextContent('No normal deals');
    // 91.3 against 80 is up 14.1%.
    expect(within(card('Take rate')).getByText('Up 14.1%')).toBeInTheDocument();
  });

  it('shows a dash and "No normal deals in this range" when there is no normal deal rate', async () => {
    await overview({
      'GET /owner/summary': summary({
        current: {
          ...PERIOD,
          dealsByKind: { PAID: 0, BARTER_LOCATION: 2, BARTER_PRODUCTS: 0 },
          takeRatePercent: null,
          takeRateAllPercent: 88.2,
        },
      }),
    });
    expect(card('Take rate')).toHaveTextContent('-');
    expect(card('Take rate')).toHaveTextContent('No normal deals in this range');
    expect(card('Take rate')).not.toHaveTextContent('%%');
  });

  it('shows a dash and no rate at all when nothing was paid', async () => {
    await overview({ 'GET /owner/summary': emptySummary() });
    expect(card('Take rate')).toHaveTextContent('-');
    expect(card('Take rate')).toHaveTextContent('No normal deals in this range');
    expect(card('Completion rate')).toHaveTextContent('-');
  });
});

describe('the revenue and deal value chart', () => {
  it('has a title, a text alternative with every point and no chart with fewer than 2 points', async () => {
    await overview();
    const chart = screen.getByRole('region', { name: 'Revenue and deal value' });
    expect(
      within(chart).getByRole('heading', { name: /Revenue and deal value/ }),
    ).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Revenue and deal value over the range' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('1 Oct 2026');
    expect(rows[1]).toHaveTextContent('₹10,000.00');
    expect(rows[1]).toHaveTextContent('₹750.00');
    expect(rows[2]).toHaveTextContent('₹28,333.00');
    expect(screen.queryByText('More history appears as deals come in.')).not.toBeInTheDocument();
  });

  it('shows the revenue in large text with "More history appears as deals come in." for one point', async () => {
    await overview({
      'GET /owner/summary': summary({ series: { bucket: 'day', points: [POINTS[0]!] } }),
    });
    const chart = screen.getByRole('region', { name: 'Revenue and deal value' });
    expect(within(chart).getByText('₹3,000.00')).toBeInTheDocument();
    expect(within(chart).getByText('More history appears as deals come in.')).toBeInTheDocument();
  });

  it('does the same for no points', async () => {
    await overview({ 'GET /owner/summary': emptySummary() });
    const chart = screen.getByRole('region', { name: 'Revenue and deal value' });
    expect(within(chart).getByText('₹0.00')).toBeInTheDocument();
    expect(within(chart).getByText('More history appears as deals come in.')).toBeInTheDocument();
  });

  it('labels a month bucket as the month and a week bucket as the week', async () => {
    await overview({
      'GET /owner/summary': summary({
        series: {
          bucket: 'month',
          points: [
            { ...POINTS[0]!, start: '2026-09' },
            { ...POINTS[1]!, start: '2026-10' },
          ],
        },
      }),
    });
    const table = screen.getByRole('table', { name: 'Revenue and deal value over the range' });
    expect(within(table).getByRole('rowheader', { name: 'Sep 2026' })).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: 'Oct 2026' })).toBeInTheDocument();
  });

  it('draws the chart with two points', async () => {
    await overview();
    const chart = screen.getByRole('region', { name: 'Revenue and deal value' });
    expect(chart.querySelector('.owner-chart-body')).not.toBeNull();
    expect(chart.querySelector('.owner-chart-empty')).toBeNull();
  });
});

describe('the Needs you panel', () => {
  const sentence = async (item: Parameters<typeof attention>[0][number], kind?: string) => {
    if (kind) setSearch(`kind=${kind}`);
    await overview({ 'GET /owner/attention': attention([item]) });
    const panel = screen.getByRole('region', { name: /Needs you/ });
    return within(panel).getByRole('listitem');
  };
  const link = (row: HTMLElement) => within(row).getByRole('link');

  it('says all clear when nothing needs the owner', async () => {
    await overview();
    const panel = screen.getByRole('region', { name: /Needs you/ });
    expect(within(panel).getByText('All clear. Nothing needs you right now.')).toBeInTheDocument();
    expect(within(panel).queryAllByRole('listitem')).toHaveLength(0);
  });

  it('writes the owed money of each stage, with the amount in whole rupees', async () => {
    const stages: Array<[string, string]> = [
      ['ADVANCE_DUE', 'advance due'],
      ['ADVANCE_RECORDED', 'advance paid, not confirmed yet'],
      ['ADVANCE_PAID', 'content not uploaded yet'],
      ['CONTENT', 'content stage'],
      ['FINAL_DUE', 'final payment due'],
      ['FINAL_RECORDED', 'final paid, not confirmed yet'],
      ['DISPUTED', 'in a dispute'],
    ];
    await overview({
      'GET /owner/attention': attention(
        stages.map(([group], i) => ({
          type: 'OWED_TO_CREATORS',
          group: group as 'ADVANCE_DUE',
          count: i === 0 ? 2 : 3,
          amountPaise: i === 0 ? 223_000 : 100_050,
          dealIds: ['a', 'b', 'c'],
        })),
      ),
    });
    const rows = within(screen.getByRole('region', { name: /Needs you/ })).getAllByRole('listitem');
    expect(rows).toHaveLength(7);
    expect(rows[0]).toHaveTextContent('2 deals: ₹2,230 owed to creators, advance due');
    expect(rows[1]).toHaveTextContent(
      '3 deals: ₹1,000.50 owed to creators, advance paid, not confirmed yet',
    );
    stages.forEach(([, text], i) => expect(rows[i]).toHaveTextContent(text));
    for (const row of rows) expect(link(row)).toHaveAttribute('href', '/owner/money');
  });

  it('writes one deal as "1 deal" and links straight to it', async () => {
    const row = await sentence({
      type: 'OWED_TO_CREATORS',
      group: 'FINAL_DUE',
      count: 1,
      amountPaise: 92_500,
      dealIds: ['deal-9'],
    });
    expect(row).toHaveTextContent('1 deal: ₹925 owed to creators, final payment due');
    expect(link(row)).toHaveAttribute('href', '/owner/deals/deal-9');
  });

  const CASES: Array<{
    type: string;
    count: number;
    amountPaise?: number | null;
    text: string;
    one?: string;
    href: string;
  }> = [
    {
      type: 'OPEN_DISPUTES',
      count: 3,
      text: '3 open disputes',
      one: '1 open dispute',
      href: '/owner/health',
    },
    {
      type: 'FAILED_FEE_PAYMENTS',
      count: 2,
      amountPaise: 177_000,
      text: '2 fee payments failed in the last 7 days: ₹1,770',
      one: '1 fee payment failed in the last 7 days: ₹885',
      href: '/owner/health',
    },
    {
      type: 'NOT_RECEIVED',
      count: 2,
      text: '2 payments to creators marked not received',
      one: '1 payment to creators marked not received',
      href: '/owner/health',
    },
    {
      type: 'FAILED_EMAILS',
      count: 4,
      text: '4 emails failed to send in the last 7 days',
      one: '1 email failed to send in the last 7 days',
      href: '/owner/health',
    },
    {
      type: 'WEBHOOK_PROBLEMS',
      count: 2,
      text: '2 Razorpay events have a problem',
      one: '1 Razorpay event has a problem',
      href: '/owner/health',
    },
    {
      type: 'SHIPPING_OVERDUE',
      count: 2,
      text: '2 products deals are past their ship-by date',
      one: '1 products deal is past its ship-by date',
      href: '/owner/deals?kind=BARTER_PRODUCTS&status=COMMISSION_PAID',
    },
    {
      type: 'PRODUCTS_NOT_RECEIVED',
      count: 2,
      text: '2 shipments marked not received',
      one: '1 shipment marked not received',
      href: '/owner/deals?kind=BARTER_PRODUCTS&status=COMMISSION_PAID',
    },
    {
      type: 'RETURNS_NOT_RECEIVED',
      count: 2,
      text: '2 returns not received back',
      one: '1 return not received back',
      href: '/owner/deals?kind=BARTER_PRODUCTS&status=APPROVED',
    },
    {
      type: 'ADDRESS_MISSING',
      count: 2,
      text: '2 creators have not added a shipping address after a day',
      one: '1 creator has not added a shipping address after a day',
      href: '/owner/deals?kind=BARTER_PRODUCTS&status=COMMISSION_PAID',
    },
  ];

  for (const c of CASES) {
    it(`writes ${c.type} for several deals, and links to the tab that shows them`, async () => {
      const row = await sentence({
        type: c.type as 'OPEN_DISPUTES',
        count: c.count,
        amountPaise: c.amountPaise ?? null,
        dealIds: ['a', 'b', 'c'],
      });
      expect(row).toHaveTextContent(c.text);
      expect(link(row)).toHaveAttribute('href', c.href);
      expect(row.querySelector('svg')).not.toBeNull();
    });

    if (c.one && c.type !== 'WEBHOOK_PROBLEMS') {
      it(`writes ${c.type} for one deal and opens that deal`, async () => {
        const row = await sentence({
          type: c.type as 'OPEN_DISPUTES',
          count: 1,
          amountPaise: c.amountPaise === undefined || c.amountPaise === null ? null : 88_500,
          dealIds: ['deal-7'],
        });
        expect(row).toHaveTextContent(c.one!);
        expect(link(row)).toHaveAttribute('href', '/owner/deals/deal-7');
      });
    }
  }

  it('links a webhook problem to Health even when there is one, since no deal is named', async () => {
    const row = await sentence({ type: 'WEBHOOK_PROBLEMS', count: 1, dealIds: [] });
    expect(row).toHaveTextContent('1 Razorpay event has a problem');
    expect(link(row)).toHaveAttribute('href', '/owner/health');
  });

  it('keeps the deal type in a link to a tab', async () => {
    const row = await sentence(
      { type: 'OPEN_DISPUTES', count: 2, dealIds: ['a', 'b'] },
      'BARTER_PRODUCTS',
    );
    expect(link(row)).toHaveAttribute('href', '/owner/health?kind=BARTER_PRODUCTS');
  });

  it('keeps the deal type in a link to one deal', async () => {
    const row = await sentence(
      { type: 'OPEN_DISPUTES', count: 1, dealIds: ['x'] },
      'BARTER_PRODUCTS',
    );
    expect(link(row)).toHaveAttribute('href', '/owner/deals/x?kind=BARTER_PRODUCTS');
  });

  it('says the panel is right now, with the range not applying', async () => {
    await overview();
    const panel = screen.getByRole('region', { name: /Needs you/ });
    fireEvent.focus(within(panel).getByRole('button', { name: 'About Needs you' }));
    expect(await within(panel).findByRole('tooltip')).toHaveTextContent(
      'date range does not apply',
    );
  });
});

describe('Latest deals', () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      dealRow({ id: `deal-${i}`, shortId: `VSDEAL0${i}`, title: `Deal number ${i}` }),
    );
  const list = (items: ReturnType<typeof dealRow>[]) => ({
    kind: 'ALL',
    items,
    nextCursor: null,
    total: items.length,
  });

  it('shows the 5 newest of the list, in the six columns', async () => {
    await overview({ 'GET /owner/deals': list(rows(8)) });
    const table = screen.getByRole('table', { name: 'Latest deals' });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent?.trim());
    expect(headers).toEqual([
      'Deal',
      'Type',
      'Brand to creator',
      'Status',
      'Deal value',
      'ValueSkins fee',
    ]);
    const body = within(table).getAllByRole('row').slice(1);
    expect(body).toHaveLength(5);
    expect(body[0]).toHaveTextContent('Deal number 0');
    expect(body[0]).toHaveTextContent('VSDEAL00');
    expect(body[0]).toHaveTextContent('@testbrand');
    expect(body[0]).toHaveTextContent('@testcreator');
    expect(body[0]).toHaveTextContent('Completed');
    expect(body[0]).toHaveTextContent('₹10,000.00');
    expect(body[0]).toHaveTextContent('₹750.00');
    expect(table).not.toHaveTextContent('Deal number 5');
    // No lime anywhere in this table: the creator's money is not in it.
    expect(table.querySelectorAll('.money-creator')).toHaveLength(0);
  });

  it('shows a badge for each deal type', async () => {
    await overview({
      'GET /owner/deals': list([
        dealRow({ id: 'a', kind: 'PAID' }),
        dealRow({ id: 'b', kind: 'BARTER_LOCATION' }),
        dealRow({ id: 'c', kind: 'BARTER_PRODUCTS' }),
      ]),
    });
    const body = within(screen.getByRole('table', { name: 'Latest deals' }))
      .getAllByRole('row')
      .slice(1);
    expect(within(body[0]!).getByText('Normal')).toHaveClass('owner-kind-badge');
    expect(within(body[1]!).getByText('At a location')).toHaveClass('owner-kind-badge');
    expect(within(body[2]!).getByText('Products shipped')).toHaveClass('owner-kind-badge');
  });

  it('writes a draft and a deal with no creator plainly', async () => {
    await overview({
      'GET /owner/deals': list([
        dealRow({
          id: 'draft',
          title: null,
          status: 'DRAFT',
          creator: null,
          budgetPaise: null,
          commissionBasePaise: null,
        }),
      ]),
    });
    const row = within(screen.getByRole('table', { name: 'Latest deals' })).getAllByRole('row')[1]!;
    expect(row).toHaveTextContent('Untitled draft');
    expect(row).toHaveTextContent('Not confirmed yet');
    expect(within(row).getAllByText('Not set')).toHaveLength(2);
  });

  it('opens the deal drawer on a click and on Enter, keeping the range and the deal type', async () => {
    setSearch('range=last-month&kind=PAID');
    await overview({ 'GET /owner/deals': list(rows(2)) });
    const row = screen.getByRole('row', { name: 'Open deal VSDEAL00' });
    fireEvent.click(row);
    expect(nav.push).toHaveBeenLastCalledWith('/owner/deals/deal-0?range=last-month&kind=PAID');
    fireEvent.keyDown(screen.getByRole('row', { name: 'Open deal VSDEAL01' }), { key: 'Enter' });
    expect(nav.push).toHaveBeenLastCalledWith('/owner/deals/deal-1?range=last-month&kind=PAID');
  });

  it('has a View all link to Deals with the same range and deal type', async () => {
    setSearch('range=last-month&kind=BARTER_LOCATION&status=COMPLETED');
    await overview({ 'GET /owner/deals': list(rows(1)) });
    const link = screen.getByRole('link', { name: 'View all' });
    expect(link).toHaveAttribute('href', '/owner/deals?range=last-month&kind=BARTER_LOCATION');
  });

  it('asks for the deals of the range and the deal type on screen', async () => {
    setSearch('range=custom&from=2026-10-01&to=2026-10-05&kind=BARTER_PRODUCTS');
    const api = await overview();
    const url = api.fetchMock.mock.calls
      .map(([input]) => new URL(String(input), 'http://localhost'))
      .find((u) => u.pathname.endsWith('/owner/deals'))!;
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: '2026-10-01',
      to: '2026-10-05',
      kind: 'BARTER_PRODUCTS',
    });
  });

  it('says so when there are no deals', async () => {
    await overview();
    expect(screen.getByText('No deals in this range yet')).toBeInTheDocument();
  });
});

describe('loading and failing, part by part', () => {
  const never = () => new Promise<Response>(() => {});

  it('shows a placeholder for every part while it loads', async () => {
    mockApi(
      overviewRoutes({
        'GET /owner/summary': never,
        'GET /owner/attention': never,
        'GET /owner/deals': never,
      }),
    );
    renderWithProviders(<OwnerPage tab="overview" />);
    expect(await screen.findByLabelText('Loading Net revenue')).toHaveAttribute(
      'aria-busy',
      'true',
    );
    for (const label of [
      'Loading Total deal value',
      'Loading Deals with fee paid',
      'Loading Take rate',
      'Loading Completion rate',
      'Loading Revenue and deal value',
      'Loading what needs you',
      'Loading the latest deals',
    ]) {
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-busy', 'true');
    }
  });

  it('fails the numbers alone, with Try again, while the other parts still show', async () => {
    let fail = true;
    await (async () => {
      mockApi(
        overviewRoutes({
          'GET /owner/summary': () =>
            fail ? apiError(500, 'INTERNAL', 'Something went wrong') : json(200, summary()),
          'GET /owner/attention': attention([
            { type: 'OPEN_DISPUTES', count: 2, dealIds: ['a', 'b'] },
          ]),
          'GET /owner/deals': { kind: 'ALL', items: [dealRow()], nextCursor: null, total: 1 },
        }),
      );
      renderWithProviders(<OwnerPage tab="overview" />);
    })();
    expect(await screen.findByText('We could not load the headline numbers')).toBeInTheDocument();
    expect(screen.getByText('We could not load the revenue chart')).toBeInTheDocument();
    // The panel and the table are untouched.
    expect(await screen.findByText('2 open disputes')).toBeInTheDocument();
    expect(await screen.findByText('Test kurta reel')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);
    expect(
      await screen.findByText('Completion rate', { selector: '.owner-headline-label' }),
    ).toBeInTheDocument();
  });

  it('fails what needs you alone, and the latest deals alone', async () => {
    mockApi(
      overviewRoutes({
        'GET /owner/attention': apiError(500, 'INTERNAL', 'Something went wrong'),
        'GET /owner/deals': apiError(500, 'INTERNAL', 'Something went wrong'),
      }),
    );
    renderWithProviders(<OwnerPage tab="overview" />);
    expect(await screen.findByText('We could not load what needs you')).toBeInTheDocument();
    expect(screen.getByText('We could not load the latest deals')).toBeInTheDocument();
    expect(
      screen.getByText('Completion rate', { selector: '.owner-headline-label' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(2);
  });

  it('goes to /owner/login when the owner session runs out', async () => {
    let live = true;
    mockApi(
      overviewRoutes({
        'GET /owner/me': () =>
          live ? json(200, { ok: true }) : apiError(401, 'UNAUTHENTICATED', 'Owner login required'),
        'GET /owner/summary': () => {
          live = false;
          return apiError(401, 'UNAUTHENTICATED', 'Owner login required');
        },
      }),
    );
    renderWithProviders(<OwnerPage tab="overview" />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/owner/login'));
  });
});
