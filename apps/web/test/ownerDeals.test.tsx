import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ownerFunnelStagesFor,
  type OwnerDealDetailResponse,
  type OwnerDealRow,
  type OwnerFunnelResponse,
  type OwnerKindFilter,
} from '@valueskins/shared';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, json, mockApi } from './helpers/api';
import { record } from './helpers/deals';
import { nav, setSearch } from './helpers/nav';
import { summary } from './helpers/ownerOverview';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');
const DEAL_ID = '0190a1b2-0000-7000-8000-000000000001';
const HIDDEN_ID = '0190a1b2-0000-7000-8000-000000000002';

/** A funnel answer for a deal type, with the stages the API lists for it. */
function funnel(kind: OwnerKindFilter = 'ALL', top = 10): OwnerFunnelResponse {
  const stages = ownerFunnelStagesFor(kind);
  return {
    kind,
    range: { from: null, to: null },
    stages: stages.map((s, i) => ({
      key: s.key,
      label: s.label,
      count: Math.max(top - i, 0),
      conversionPercent: i === 0 ? null : 90,
    })),
    cancelled: { total: 0, byStage: [] },
    averages: {
      applicationsPerPublishedDeal: 1.5,
      revisionRequestsPerDeal: null,
      daysBetweenStages: [
        { from: 'DRAFTED', to: 'PUBLISHED', days: 1, averageHours: 30, medianHours: 4, deals: 8 },
      ],
    },
  };
}

/** The routes the Deals tab calls, with sensible answers. Override any. */
function routes(over: Record<string, unknown> = {}) {
  return {
    'GET /owner/me': { ok: true },
    'GET /owner/summary': summary(),
    'GET /owner/funnel': funnel(),
    'GET /owner/deals': list([]),
    ...over,
  };
}

function row(over: Partial<OwnerDealRow> = {}): OwnerDealRow {
  return {
    id: DEAL_ID,
    shortId: 'VS7K2M9P',
    title: 'Test kurta reel',
    status: 'COMPLETED',
    hidden: false,
    hiddenAt: null,
    brand: {
      username: 'testbrand',
      name: 'Test Brand',
      billingName: 'Test Brand Private Limited',
      gstin: '29ABCDE1234F1Z5',
    },
    creator: { username: 'testcreator', name: 'Test Creator' },
    applicationCount: 3,
    kind: 'PAID',
    productDisposition: null,
    productLineCount: 0,
    latestShipmentStatus: null,
    latestReturnStatus: null,
    budgetPaise: 1_000_000,
    creatorAmountPaise: 925_000,
    advancePaise: 277_500,
    finalPaise: 647_500,
    commissionBasePaise: 75_000,
    commissionGstPaise: 13_500,
    commissionTotalPaise: 88_500,
    createdAt: '2026-09-28T05:00:00.000Z',
    publishedAt: '2026-09-29T05:00:00.000Z',
    confirmedAt: '2026-10-01T05:00:00.000Z',
    commissionPaidAt: '2026-10-02T06:04:00.000Z',
    advancePaidAt: '2026-10-03T08:45:00.000Z',
    completedAt: '2026-10-07T09:00:00.000Z',
    invoices: [
      { kind: 'COMMISSION_TAX_INVOICE', number: 'VS/2026-27/000123' },
      { kind: 'ADVANCE_PAYMENT_RECORD', number: 'VS-PR/2026-27/000045' },
    ],
    razorpayFeePaise: 2_089,
    netPaise: 72_911,
    razorpayFeeUnavailable: false,
    ...over,
  };
}

const DRAFT = row({
  id: HIDDEN_ID,
  shortId: 'VS3H8D2Q',
  title: null,
  status: 'DRAFT',
  creator: null,
  applicationCount: 0,
  budgetPaise: null,
  creatorAmountPaise: null,
  advancePaise: null,
  finalPaise: null,
  commissionBasePaise: null,
  commissionGstPaise: null,
  commissionTotalPaise: null,
  publishedAt: null,
  confirmedAt: null,
  commissionPaidAt: null,
  advancePaidAt: null,
  completedAt: null,
  invoices: [],
  razorpayFeePaise: null,
  netPaise: null,
});

function list(items: OwnerDealRow[], over: { nextCursor?: string | null; total?: number } = {}) {
  return { items, nextCursor: over.nextCursor ?? null, total: over.total ?? items.length };
}

/** The query of every deal list request, in order. */
function dealQueries(fetchMock: ReturnType<typeof mockApi>['fetchMock']): URLSearchParams[] {
  return fetchMock.mock.calls
    .map(([input]) => new URL(String(input), 'http://localhost'))
    .filter((url) => url.pathname.endsWith('/owner/deals'))
    .map((url) => url.searchParams);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

function detail(over: Partial<OwnerDealDetailResponse> = {}): OwnerDealDetailResponse {
  return {
    kind: 'ALL',
    deal: row(),
    barter: null,
    products: [],
    productValueInformation: null,
    shipments: [],
    returns: [],
    contentLink: 'https://www.instagram.com/reel/TESTREEL02/',
    contentUploads: [
      {
        link: 'https://www.instagram.com/reel/TESTREEL01/',
        uploadedAt: '2026-10-04T10:00:00.000Z',
      },
      {
        link: 'https://www.instagram.com/reel/TESTREEL02/',
        uploadedAt: '2026-10-05T10:00:00.000Z',
      },
    ],
    payments: [
      {
        id: '0190a0e8-52b5-75d3-999f-4570bcd49500',
        type: 'COMMISSION',
        status: 'CAPTURED',
        amountPaise: 88_500,
        razorpayOrderId: 'order_TESTORDER01',
        razorpayPaymentId: 'pay_TESTPAY01',
        failureReason: null,
        capturedAt: '2026-10-02T06:04:00.000Z',
        razorpayFeePaise: 1770,
        razorpayTaxPaise: 319,
        invoiceNumber: 'VS/2026-27/000123',
        createdAt: '2026-10-02T06:00:00.000Z',
      },
    ],
    directPayments: [
      record({ status: 'CONFIRMED', confirmedAt: '2026-10-03T08:45:00.000Z' }),
      record({
        id: '0190a0e8-52b5-75d3-999f-4570bcd49201',
        stage: 'FINAL',
        amountPaise: 647_500,
        reference: '412345678902',
        status: 'DISPUTED',
        disputedAt: '2026-10-06T08:00:00.000Z',
        disputeReason: 'Nothing arrived in my account.',
      }),
    ],
    disputes: [
      {
        id: '0190a0e8-52b5-75d3-999f-4570bcd49300',
        dealId: DEAL_ID,
        dealShortId: 'VS7K2M9P',
        dealTitle: 'Test kurta reel',
        subject: 'Cannot shoot before the deadline',
        description: 'A family matter. I have not started the shoot.',
        status: 'RESOLVED',
        raisedBy: { id: 'creator-id', username: 'testcreator', role: 'CREATOR' },
        resolution: 'The deadline was moved by a week.',
        refundReference: null,
        resolvedBy: { id: null, username: 'admin' },
        resolvedAt: '2026-10-06T10:00:00.000Z',
        createdAt: '2026-10-05T13:00:00.000Z',
      },
    ],
    emails: [
      {
        id: '0190a0e8-52b5-75d3-999f-4570bcd49400',
        template: 'commissionPaidBrand',
        subject: 'ValueSkins fee paid: Test kurta reel',
        bodyText: 'Your fee is paid. The tax invoice is attached.',
        toEmail: 'brand@example.test',
        cc: [],
        status: 'SENT',
        provider: 'resend',
        error: null,
        attachmentNames: ['VS-2026-27-000123.pdf'],
        createdAt: '2026-10-02T06:04:00.000Z',
        sentAt: '2026-10-02T06:04:05.000Z',
      },
    ],
    events: [],
    ...over,
  };
}

/** A products deal with money, kept or returned, with every barter record. */
function productsDetail(
  disposition: 'KEEP' | 'RETURN',
  over: Partial<OwnerDealDetailResponse> = {},
) {
  return detail({
    deal: row({
      kind: 'BARTER_PRODUCTS',
      productDisposition: disposition,
      status: 'PRODUCT_RECEIVED',
      budgetPaise: 588_500,
      creatorAmountPaise: 500_000,
      advancePaise: 0,
      finalPaise: 500_000,
      advancePaidAt: null,
      invoices: [{ kind: 'COMMISSION_TAX_INVOICE', number: 'VS/2026-27/000124' }],
    }),
    products: [
      { name: 'Test cotton kurta', quantity: 2 },
      { name: 'Test dupatta', quantity: 1 },
    ],
    productValueInformation: { retailPricePaise: 450_000, informationOnly: true },
    shipments: [
      {
        id: 'ship-1',
        courierName: 'Delhivery',
        trackingId: 'TESTTRACK001',
        recordedAt: '2026-10-03T05:00:00.000Z',
        receivedAt: '2026-10-05T05:00:00.000Z',
        disputedAt: null,
        disputeReason: null,
        status: 'RECEIVED',
      },
    ],
    returns:
      disposition === 'RETURN'
        ? [
            {
              id: 'ret-1',
              courierName: 'Blue Dart',
              trackingId: 'TESTRETURN01',
              recordedAt: '2026-10-07T05:00:00.000Z',
              returnedAt: null,
              disputedAt: '2026-10-08T05:00:00.000Z',
              disputeReason: 'The box never came back.',
              status: 'NOT_RECEIVED',
            },
          ]
        : [],
    barter: {
      courierPartner: 'Delhivery',
      shipWithinDays: 5,
      contentDueDays: 14,
      shipByDate: '2026-10-08',
      shippingOverdue: true,
    },
    shippingAddress: {
      entered: true,
      masked: { recipientInitials: 'A. K.', city: 'Pune', state: 'Maharashtra' },
    },
    directPayments: [],
    ...over,
  });
}

/**
 * Nothing private reaches the owner drawer: no full UPI ID, no phone number, no PIN code and no
 * street address. The API sends only initials, city and state, and the drawer shows only those.
 */
function expectNothingPrivate() {
  const text = document.body.textContent ?? '';
  expect(text).not.toMatch(/test@okfakebank/);
  expect(text).not.toMatch(/(?<!\d)[6-9]\d{9}(?!\d)/);
  expect(text).not.toMatch(/(?<![\d/])4110\d{2}(?!\d)/);
  expect(text).not.toMatch(/Flat|Street|Road|Lane|Phone/);
}

describe('the Deals tab cards and funnel', () => {
  it('shows the five cards from the funnel and the summary, against the period before', async () => {
    setSearch('range=last-month');
    const api = mockApi(
      routes({
        'GET /owner/summary': summary({ previousRange: { from: '2026-08-01', to: '2026-08-31' } }),
        'GET /owner/funnel': () => {
          const last = api.fetchMock.mock.calls
            .map(([input]) => new URL(String(input), 'http://localhost'))
            .filter((u) => u.pathname.endsWith('/owner/funnel'))
            .at(-1)!;
          return json(200, funnel('ALL', last.searchParams.get('from') === '2026-08-01' ? 5 : 10));
        },
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" />);
    const card = (label: string) =>
      vi.waitFor(() => {
        const found = [...document.querySelectorAll<HTMLElement>('.owner-headline')].find((c) =>
          c.querySelector('.owner-headline-label')?.textContent?.startsWith(label),
        );
        if (!found?.querySelector('.owner-headline-value')) throw new Error(`No ${label} yet`);
        return found;
      });
    expect(await card('Published')).toHaveTextContent('9');
    expect(await card('Confirmed')).toHaveTextContent('7');
    expect(await card('Completed')).toHaveTextContent('3');
    expect(await card('Completion rate')).toHaveTextContent('50.0%');
    expect(await card('Applications per published deal')).toHaveTextContent('1.5');
    // The funnel is asked again for the period before, and Published went from 4 to 9.
    await vi.waitFor(() => expect(within(document.body).getByLabelText('Up 125%')).toBeTruthy());
    const froms = api.fetchMock.mock.calls
      .map(([input]) => new URL(String(input), 'http://localhost'))
      .filter((u) => u.pathname.endsWith('/owner/funnel'))
      .map((u) => u.searchParams.get('from'));
    expect(froms).toEqual(expect.arrayContaining(['2026-09-01', '2026-08-01']));
  });

  for (const [kind, extra, missing] of [
    ['ALL', null, ['Advance confirmed', 'Products received']],
    ['PAID', 'Advance confirmed', ['Products received']],
    ['BARTER_PRODUCTS', 'Products received', ['Advance confirmed']],
    ['BARTER_LOCATION', null, ['Advance confirmed', 'Products received']],
  ] as const) {
    it(`draws the funnel from the stages the API lists for ${kind}`, async () => {
      if (kind !== 'ALL') setSearch(`kind=${kind}`);
      mockApi(routes({ 'GET /owner/funnel': funnel(kind) }));
      renderWithProviders(<OwnerPage tab="deals" />);
      const table = (await screen.findByText('Deal funnel', { selector: 'caption' })).closest(
        'table',
      )!;
      const names = within(table)
        .getAllByRole('rowheader')
        .map((h) => h.textContent);
      expect(names).toEqual(ownerFunnelStagesFor(kind).map((s) => s.label));
      if (extra) expect(names).toContain(extra);
      for (const label of missing) expect(names).not.toContain(label);
      const [, second] = within(table).getAllByRole('row').slice(1);
      expect(second).toHaveTextContent('90%');
    });
  }

  it('shows the time between stages as median and average', async () => {
    mockApi(routes());
    renderWithProviders(<OwnerPage tab="deals" />);
    const table = (await screen.findByText('Time between stages')).closest('table')!;
    const [, first] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent('DraftedPublished4 h30 h8');
  });

  it('writes the cancelled deals as one line, and nothing when there are none', async () => {
    mockApi(
      routes({
        'GET /owner/funnel': {
          ...funnel(),
          cancelled: {
            total: 3,
            byStage: [
              { key: 'PUBLISHED', label: 'Published, no creator confirmed', count: 2 },
              { key: 'FEE_PAID', label: 'Fee paid, advance not confirmed', count: 1 },
            ],
          },
        },
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(
      await screen.findByText(
        '3 cancelled: 2 published, no creator confirmed; 1 fee paid, advance not confirmed',
      ),
    ).toBeInTheDocument();
  });

  it('has no cancelled line when nothing was cancelled', async () => {
    mockApi(routes());
    renderWithProviders(<OwnerPage tab="deals" />);
    await screen.findByText('Time between stages');
    expect(screen.queryByText(/cancelled:/)).toBeNull();
  });
});

describe('/owner every deal', () => {
  it('has the 7 columns, the kind badge, and lime only on the creator amount', async () => {
    const api = mockApi(routes({ 'GET /owner/deals': list([row(), DRAFT]) }));
    renderWithProviders(<OwnerPage tab="deals" />);
    const table = await screen.findByRole('table', { name: 'Every deal' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual([
      'Deal',
      'Brand to creator',
      'Status',
      'Deal value',
      'Creator amount',
      'ValueSkins fee',
      'Created',
    ]);
    const [first, second] = within(table).getAllByRole('row').slice(1);
    const cells = (r: HTMLElement) => within(r).getAllByRole('cell');
    expect(cells(first!)[0]).toHaveTextContent('Test kurta reelVS7K2M9P Normal');
    expect(cells(first!)[0]!.querySelector('.owner-kind-badge')).toHaveTextContent('Normal');
    expect(cells(first!)[1]).toHaveTextContent('@testbrand to @testcreator');
    expect(cells(first!)[2]).toHaveTextContent('Completed');
    expect(cells(first!)[3]).toHaveTextContent('₹10,000.00');
    expect(cells(first!)[4]).toHaveTextContent('₹9,250.00');
    expect(cells(first!)[5]).toHaveTextContent('₹750.00');
    expect(cells(first!)[6]).toHaveTextContent('28 Sep 2026');
    expect(first!.querySelectorAll('.money-creator')).toHaveLength(1);
    expect(cells(first!)[4]!.querySelector('.money-creator')).not.toBeNull();

    expect(cells(second!)[0]).toHaveTextContent('Untitled draftVS3H8D2Q');
    expect(cells(second!)[1]).toHaveTextContent('@testbrand to no creator yet');
    expect(cells(second!)[3]).toHaveTextContent('Not set');
    expect(screen.getByText('2 deals')).toBeInTheDocument();
    expect(dealQueries(api.fetchMock).map((q) => q.toString())).toEqual(['']);
  });

  it('says Products only or Visit only, in grey with no lime, for a barter deal with no money', async () => {
    mockApi(
      routes({
        'GET /owner/deals': list([
          row({ id: 'p', shortId: 'VSPROD01', kind: 'BARTER_PRODUCTS', creatorAmountPaise: 0 }),
          row({ id: 'l', shortId: 'VSLOC001', kind: 'BARTER_LOCATION', creatorAmountPaise: 0 }),
          row({
            id: 'm',
            shortId: 'VSLOC002',
            kind: 'BARTER_LOCATION',
            creatorAmountPaise: 300_000,
          }),
        ]),
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" />);
    const table = await screen.findByRole('table', { name: 'Every deal' });
    const [products, location, money] = within(table).getAllByRole('row').slice(1);
    const creator = (r: HTMLElement) => within(r).getAllByRole('cell')[4]!;
    expect(creator(products!)).toHaveTextContent('Products only');
    expect(creator(products!).querySelector('.c-ink-3')).not.toBeNull();
    expect(creator(products!).querySelector('.money-creator')).toBeNull();
    expect(creator(location!)).toHaveTextContent('Visit only');
    expect(creator(location!).querySelector('.money-creator')).toBeNull();
    expect(creator(money!)).toHaveTextContent('₹3,000.00');
    expect(creator(money!).querySelector('.money-creator')).not.toBeNull();
    expect(within(products!).getAllByRole('cell')[0]).toHaveTextContent('Products shipped');
  });

  it('sorts the page shown by a column header, and says so', async () => {
    mockApi(
      routes({
        'GET /owner/deals': list([
          row({ id: 'a', shortId: 'VSA00001', budgetPaise: 500_000 }),
          row({ id: 'b', shortId: 'VSB00001', budgetPaise: 2_000_000 }),
          row({ id: 'c', shortId: 'VSC00001', budgetPaise: 1_000_000 }),
        ]),
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" />);
    const table = await screen.findByRole('table', { name: 'Every deal' });
    const order = () =>
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((r) => r.querySelector('.t-mono')!.textContent);
    expect(order()).toEqual(['VSA00001', 'VSB00001', 'VSC00001']);
    fireEvent.click(within(table).getByRole('button', { name: 'Deal value' }));
    expect(order()).toEqual(['VSA00001', 'VSC00001', 'VSB00001']);
    fireEvent.click(within(table).getByRole('button', { name: /Deal value/ }));
    expect(order()).toEqual(['VSB00001', 'VSC00001', 'VSA00001']);
    screen.getByRole('button', { name: 'About Every deal' }).focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Sorting by a column sorts the 25 deals of the page shown.',
    );
  });

  it('sends the range, status, search and hidden toggle from the page URL', async () => {
    setSearch('range=last-month&status=PRODUCT_RECEIVED&q=testbrand&hidden=true');
    const api = mockApi(routes());
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(await screen.findByText('No deals match these filters')).toBeInTheDocument();
    expect(Object.fromEntries(dealQueries(api.fetchMock)[0]!)).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
      status: 'PRODUCT_RECEIVED',
      q: 'testbrand',
      showHidden: 'true',
    });
    expect(screen.getByLabelText('Status')).toHaveValue('PRODUCT_RECEIVED');
    expect(
      within(screen.getByLabelText('Status')).getByRole('option', { name: 'Products received' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Search')).toHaveValue('testbrand');
    expect(screen.getByLabelText('Show hidden deals')).toBeChecked();
  });

  it('puts the status, the search and the hidden toggle in the page URL', async () => {
    setSearch('range=last-month');
    mockApi(routes({ 'GET /owner/deals': list([row()]) }));
    renderWithProviders(<OwnerPage tab="deals" />);
    await screen.findByRole('table', { name: 'Every deal' });

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'COMPLETED' } });
    expect(nav.replace).toHaveBeenLastCalledWith('/owner/deals?range=last-month&status=COMPLETED');

    fireEvent.click(screen.getByLabelText('Show hidden deals'));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner/deals?range=last-month&hidden=true');

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: ' @TestBrand ' } });
    await waitFor(() =>
      expect(nav.replace).toHaveBeenLastCalledWith('/owner/deals?range=last-month&q=TestBrand'),
    );
  });

  it('greys out a hidden deal', async () => {
    setSearch('hidden=true');
    mockApi(
      routes({
        'GET /owner/deals': list([row({ hidden: true, hiddenAt: '2026-10-08T05:00:00.000Z' })]),
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" />);
    const open = await screen.findByRole('row', { name: 'Open deal VS7K2M9P' });
    expect(open).toHaveClass('owner-row-hidden');
    expect(open).toHaveTextContent('Hidden from totals');
  });

  it('says when there are no deals at all', async () => {
    mockApi(routes());
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(await screen.findByText('No deals yet')).toBeInTheDocument();
  });

  it('pages with Next and Previous over the cursor', async () => {
    const api = mockApi(
      routes({
        'GET /owner/deals': () => {
          const last = dealQueries(api.fetchMock).at(-1)!;
          return json(
            200,
            last.get('cursor') === 'CURSOR2'
              ? list([DRAFT], { total: 26 })
              : list([row()], { nextCursor: 'CURSOR2', total: 26 }),
          );
        },
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(await screen.findByText('Test kurta reel')).toBeInTheDocument();
    expect(screen.getByText('26 deals')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('VS3H8D2Q')).toBeInTheDocument();
    expect(dealQueries(api.fetchMock).at(-1)!.get('cursor')).toBe('CURSOR2');

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Test kurta reel')).toBeInTheDocument();
  });

  it('shows a load error for the deals with Try again', async () => {
    mockApi(routes({ 'GET /owner/deals': apiError(500, 'INTERNAL', 'Something went wrong') }));
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(await screen.findByText('We could not load the deals')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0);
  });

  it('opens the drawer address of a row, keeping the range and filters', async () => {
    setSearch('range=last-month&status=COMPLETED');
    mockApi(routes({ 'GET /owner/deals': list([row()]) }));
    renderWithProviders(<OwnerPage tab="deals" />);
    fireEvent.click(await screen.findByRole('row', { name: 'Open deal VS7K2M9P' }));
    expect(nav.push).toHaveBeenCalledWith(
      `/owner/deals/${DEAL_ID}?range=last-month&status=COMPLETED`,
    );
    fireEvent.keyDown(screen.getByRole('row', { name: 'Open deal VS7K2M9P' }), { key: 'Enter' });
    expect(nav.push).toHaveBeenCalledTimes(2);
  });
});

describe('/owner/deals/<id> drawer', () => {
  const group = (name: string) => screen.getByRole('region', { name });

  it('shows a normal deal under People, Money, Dates, Payments, Content, Disputes, Emails and History', async () => {
    mockApi(routes({ [`GET /owner/deals/${DEAL_ID}`]: detail() }));
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);

    expect(await screen.findByRole('heading', { name: 'Test kurta reel' })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Deal' })).toBeInTheDocument();
    const names = [...document.querySelectorAll('.owner-dgroup-title')].map((h) => h.textContent);
    expect(names).toEqual([
      'People',
      'Money',
      'Dates',
      'Payments',
      'Content',
      'Disputes',
      'Emails',
      'History',
    ]);
    expect(group('People')).toHaveTextContent('Test Brand Private Limited');
    expect(group('People')).toHaveTextContent('29ABCDE1234F1Z5');
    expect(group('Money')).toHaveTextContent('Creator amount₹9,250.00');
    expect(group('Money')).toHaveTextContent('Advance₹2,775.00');
    expect(group('Money')).toHaveTextContent('Razorpay fee₹20.89');
    expect(group('Money')).toHaveTextContent('Net to ValueSkins₹729.11');
    expect(group('Money')).toHaveTextContent('VS-PR/2026-27/000045');
    expect(group('Dates')).toHaveTextContent('Advance confirmed3 Oct 2026');
    expect(group('Payments')).toHaveTextContent('order_TESTORDER01');
    expect(within(group('Payments')).getAllByText('te•••@okfakebank').length).toBeGreaterThan(0);
    expect(group('Payments')).toHaveTextContent('Nothing arrived in my account.');
    expect(
      within(group('Content')).getByRole('link', {
        name: 'https://www.instagram.com/reel/TESTREEL01/',
      }),
    ).toBeInTheDocument();
    expect(group('Content')).toHaveTextContent('Latest');
    expect(group('Disputes')).toHaveTextContent('Cannot shoot before the deadline');
    expect(group('Disputes')).toHaveTextContent('The deadline was moved by a week.');
    expect(group('Emails')).toHaveTextContent('ValueSkins fee paid: Test kurta reel');
    expect(screen.queryByRole('region', { name: 'Barter' })).toBeNull();
    expectNothingPrivate();

    // Read only apart from hiding: nothing to cancel, resolve, resend or confirm, no admin link.
    for (const name of [/Cancel/, /Resolve/, /Resend/, /Confirm/]) {
      expect(within(screen.getByRole('dialog')).queryByRole('button', { name })).toBeNull();
    }
    expect(document.querySelector('a[href^="/admin"]')).toBeNull();
  });

  it('shows the Barter group of a products deal to return, with overdue shipping', async () => {
    mockApi(routes({ [`GET /owner/deals/${DEAL_ID}`]: productsDetail('RETURN') }));
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    const barter = await screen.findByRole('region', { name: 'Barter' });
    expect(barter).toHaveTextContent('TypeProducts shipped');
    expect(barter).toHaveTextContent('Keep or returnThe creator returns the products');
    expect(barter).toHaveTextContent('Test cotton kurta, 2');
    expect(barter).toHaveTextContent('Test dupatta, 1');
    expect(barter).toHaveTextContent('Retail price (information only)₹4,500.00');
    expect(barter.querySelector('.money-creator')).toBeNull();
    expect(barter).toHaveTextContent('Courier partnerDelhivery');
    expect(barter).toHaveTextContent('Ship within5 days of the address');
    expect(barter).toHaveTextContent('Content due14 days after the products arrive');
    expect(barter).toHaveTextContent('Ship by8 Oct 2026 Shipping overdue');
    expect(barter).toHaveTextContent('AddressA. K., Pune, Maharashtra');
    expect(barter).toHaveTextContent('Delhivery, TESTTRACK001');
    expect(barter).toHaveTextContent('Received 5 Oct 2026');
    expect(barter).toHaveTextContent('Blue Dart, TESTRETURN01');
    expect(barter).toHaveTextContent('Not received back');
    expect(barter).toHaveTextContent('The box never came back.');
    // One payment and no advance on a barter deal.
    expect(group('Money')).toHaveTextContent('Money for the creator₹5,000.00');
    expect(group('Money')).not.toHaveTextContent(/Advance|Final/);
    expect(group('Dates')).not.toHaveTextContent('Advance confirmed');
    expectNothingPrivate();
  });

  it('shows a products deal to keep, with no returns part and no overdue', async () => {
    mockApi(
      routes({
        [`GET /owner/deals/${DEAL_ID}`]: productsDetail('KEEP', {
          barter: {
            courierPartner: 'Delhivery',
            shipWithinDays: 5,
            contentDueDays: 14,
            shipByDate: '2026-10-12',
            shippingOverdue: false,
          },
        }),
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    const barter = await screen.findByRole('region', { name: 'Barter' });
    expect(barter).toHaveTextContent('The creator keeps the products');
    expect(barter).toHaveTextContent('Ship by12 Oct 2026');
    expect(barter).not.toHaveTextContent('Shipping overdue');
    expect(within(barter).queryByRole('heading', { name: 'Returns' })).toBeNull();
  });

  it('shows a location deal with only what applies to it', async () => {
    mockApi(
      routes({
        [`GET /owner/deals/${DEAL_ID}`]: detail({
          deal: row({
            kind: 'BARTER_LOCATION',
            creatorAmountPaise: 0,
            advancePaise: 0,
            finalPaise: 0,
            advancePaidAt: null,
            invoices: [],
          }),
          directPayments: [],
          barter: {
            courierPartner: null,
            shipWithinDays: null,
            contentDueDays: null,
            shipByDate: null,
            shippingOverdue: false,
          },
        }),
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    const barter = await screen.findByRole('region', { name: 'Barter' });
    expect(barter).toHaveTextContent('TypeAt a location');
    for (const text of ['Courier', 'Ship by', 'Retail price', 'Shipments', 'Address']) {
      expect(barter).not.toHaveTextContent(text);
    }
    expect(group('Money')).toHaveTextContent('Money for the creatorNone');
    expectNothingPrivate();
  });

  it('hides the deal from the totals from the drawer, and reloads the numbers', async () => {
    let hidden = false;
    const api = mockApi(
      routes({
        'GET /owner/deals': () => json(200, list([row({ hidden })])),
        [`GET /owner/deals/${DEAL_ID}`]: () => json(200, detail({ deal: row({ hidden }) })),
        [`POST /owner/deals/${DEAL_ID}/hide`]: () => {
          hidden = true;
          return json(200, { ok: true });
        },
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    const calls = (path: string) =>
      api.fetchMock.mock.calls.filter(([input]) => String(input).includes(path)).length;
    await waitFor(() => expect(calls('/owner/funnel')).toBeGreaterThan(0));
    await waitFor(() => expect(calls('/owner/summary')).toBeGreaterThan(0));
    const funnelBefore = calls('/owner/funnel');
    const summaryBefore = calls('/owner/summary');
    fireEvent.click(await screen.findByRole('button', { name: 'Hide from totals: VS7K2M9P' }));
    expect(await screen.findByRole('button', { name: 'Show again: VS7K2M9P' })).toBeInTheDocument();
    expect(api.called(`POST /owner/deals/${DEAL_ID}/hide`)).toHaveLength(1);
    expect(within(screen.getByRole('dialog')).getByText('Hidden from totals')).toBeInTheDocument();
    await waitFor(() => expect(calls('/owner/funnel')).toBeGreaterThan(funnelBefore));
    await waitFor(() => expect(calls('/owner/summary')).toBeGreaterThan(summaryBefore));
  });

  it('shows the deal again from the drawer', async () => {
    let hidden = true;
    const api = mockApi(
      routes({
        [`GET /owner/deals/${DEAL_ID}`]: () =>
          json(
            200,
            detail({
              deal: row({ hidden, hiddenAt: hidden ? '2026-10-08T05:00:00.000Z' : null }),
            }),
          ),
        [`POST /owner/deals/${DEAL_ID}/unhide`]: () => {
          hidden = false;
          return json(200, { ok: true });
        },
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    expect(await screen.findByRole('region', { name: 'Dates' })).toHaveTextContent(
      'Hidden from totals8 Oct 2026',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show again: VS7K2M9P' }));
    expect(
      await screen.findByRole('button', { name: 'Hide from totals: VS7K2M9P' }),
    ).toBeInTheDocument();
    expect(api.called(`POST /owner/deals/${DEAL_ID}/unhide`)).toHaveLength(1);
  });

  it('says when hiding fails and keeps the deal', async () => {
    mockApi(
      routes({
        [`GET /owner/deals/${DEAL_ID}`]: detail(),
        [`POST /owner/deals/${DEAL_ID}/hide`]: apiError(500, 'INTERNAL', 'Something went wrong'),
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide from totals: VS7K2M9P' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide from totals: VS7K2M9P' })).toBeInTheDocument();
  });

  it('opens from the deep link on the Deals tab, behind the table, and Escape closes it keeping the range', async () => {
    setSearch('range=last-month&kind=PAID');
    const api = mockApi(
      routes({
        'GET /owner/deals': list([row()]),
        [`GET /owner/deals/${DEAL_ID}`]: detail(),
      }),
    );
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    const dialog = await screen.findByRole('dialog', { name: 'Deal' });
    expect(screen.getByRole('heading', { level: 1, name: 'Deals' })).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Every deal' })).toBeInTheDocument();
    // The deal is asked for without the deal type.
    const asked = api.fetchMock.mock.calls
      .map(([input]) => new URL(String(input), 'http://localhost'))
      .filter((u) => u.pathname.endsWith(`/owner/deals/${DEAL_ID}`));
    expect(asked[0]!.search).toBe('');
    await waitFor(() => expect(dialog).toHaveFocus());
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(nav.replace).toHaveBeenCalledWith('/owner/deals?range=last-month&kind=PAID');
  });

  it('shows a load error for an unknown deal', async () => {
    mockApi(routes({ [`GET /owner/deals/${DEAL_ID}`]: apiError(404, 'NOT_FOUND', 'Not found') }));
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    expect(await screen.findByText('We could not load this deal')).toBeInTheDocument();
  });

  it('goes to /owner/login without an owner session', async () => {
    mockApi({ 'GET /owner/me': apiError(401, 'UNAUTHENTICATED', 'Owner login required') });
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/owner/login'));
  });
});
