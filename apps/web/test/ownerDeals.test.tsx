import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnerDealDetailResponse, OwnerDealRow } from '@valueskins/shared';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, json, mockApi } from './helpers/api';
import { record } from './helpers/deals';
import { nav, setSearch } from './helpers/nav';
import { OWNER_PEOPLE_EMPTY } from './helpers/ownerPeople';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');
const DEAL_ID = '0190a1b2-0000-7000-8000-000000000001';
const HIDDEN_ID = '0190a1b2-0000-7000-8000-000000000002';

const EMPTY_SUMMARY = {
  range: { from: null, to: null },
  cards: {
    paidDeals: 0,
    dealsByKind: { PAID: 0, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
    totalDealValuePaise: 0,
    creatorsEarnedPaise: 0,
    revenuePaise: 0,
    gstPaise: 0,
    brandsPaidPaise: 0,
    averageBudgetPaise: 0,
    averageFeePaise: 0,
    cancelledAfterFeeCount: 0,
  },
  months: [],
};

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

describe('/owner every deal', () => {
  it('lists every column, with creator money in lime and a link to the deal page', async () => {
    const api = mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': list([row(), DRAFT]),
    });
    renderWithProviders(<OwnerPage tab="deals" />);

    const table = await screen.findByRole('region', { name: 'Deals table' });
    expect(
      screen.getByText(
        'By the date the deal was created. Dates in India Standard Time. Drafts included, newest first.',
      ),
    ).toBeInTheDocument();
    expect(table.querySelectorAll('thead th')).toHaveLength(22);
    const [first, second] = within(table).getAllByRole('row').slice(1);
    const cell = (r: HTMLElement, label: string) => r.querySelector(`td[data-label="${label}"]`)!;

    expect(within(first!).getByRole('link', { name: /VS7K2M9P/ })).toHaveAttribute(
      'href',
      `/owner/deals/${DEAL_ID}`,
    );
    expect(cell(first!, 'Deal')).toHaveTextContent('Test kurta reel');
    expect(cell(first!, 'Status')).toHaveTextContent('Completed');
    expect(cell(first!, 'Brand')).toHaveTextContent('@testbrand');
    expect(cell(first!, 'Brand')).toHaveTextContent('Test Brand Private Limited');
    expect(cell(first!, 'Brand')).toHaveTextContent('29ABCDE1234F1Z5');
    expect(cell(first!, 'Creator')).toHaveTextContent('@testcreator');
    expect(cell(first!, 'Applications')).toHaveTextContent('3');
    expect(cell(first!, 'Budget')).toHaveTextContent('₹10,000.00');
    expect(cell(first!, 'Creator amount')).toHaveTextContent('₹9,250.00');
    expect(cell(first!, 'Advance')).toHaveTextContent('₹2,775.00');
    expect(cell(first!, 'Final')).toHaveTextContent('₹6,475.00');
    expect(cell(first!, 'ValueSkins fee')).toHaveTextContent('₹750.00');
    expect(cell(first!, 'GST')).toHaveTextContent('₹135.00');
    expect(cell(first!, 'Brand paid')).toHaveTextContent('₹885.00');
    expect(cell(first!, 'Razorpay fee')).toHaveTextContent('₹20.89');
    expect(cell(first!, 'Net')).toHaveTextContent('₹729.11');
    expect(cell(first!, 'Created')).toHaveTextContent('28 Sep 2026');
    expect(cell(first!, 'Fee paid')).toHaveTextContent('2 Oct 2026');
    expect(cell(first!, 'Completed')).toHaveTextContent('7 Oct 2026');
    expect(cell(first!, 'Invoices')).toHaveTextContent('VS/2026-27/000123');
    expect(cell(first!, 'Invoices')).toHaveTextContent('VS-PR/2026-27/000045');
    // Lime only on the creator amount, the advance and the final.
    expect(first!.querySelectorAll('.money-creator')).toHaveLength(3);
    expect(cell(first!, 'ValueSkins fee').querySelector('.money-creator')).toBeNull();

    expect(cell(second!, 'Deal')).toHaveTextContent('VS3H8D2Q');
    expect(cell(second!, 'Status')).toHaveTextContent('Draft');
    expect(cell(second!, 'Razorpay fee')).toHaveTextContent('None');
    expect(screen.getByText('2 deals')).toBeInTheDocument();
    expect(dealQueries(api.fetchMock).map((q) => q.toString())).toEqual(['']);
  });

  it('sends the range, status, search and hidden toggle from the page URL', async () => {
    setSearch('range=last-month&status=OPEN&q=testbrand&hidden=true');
    const api = mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': list([]),
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(await screen.findByText('No deals match these filters')).toBeInTheDocument();
    const query = dealQueries(api.fetchMock)[0]!;
    expect(Object.fromEntries(query)).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
      status: 'OPEN',
      q: 'testbrand',
      showHidden: 'true',
    });
    expect(screen.getByLabelText('Status')).toHaveValue('OPEN');
    expect(screen.getByLabelText('Search')).toHaveValue('testbrand');
    expect(screen.getByLabelText('Show hidden deals')).toBeChecked();
  });

  it('puts the status, the search and the hidden toggle in the page URL', async () => {
    setSearch('range=last-month');
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': list([row()]),
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    await screen.findByRole('region', { name: 'Deals table' });

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'COMPLETED' } });
    expect(nav.replace).toHaveBeenLastCalledWith('/owner/deals?range=last-month&status=COMPLETED');

    fireEvent.click(screen.getByLabelText('Show hidden deals'));
    expect(nav.replace).toHaveBeenLastCalledWith('/owner/deals?range=last-month&hidden=true');

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: ' @TestBrand ' } });
    await waitFor(() =>
      expect(nav.replace).toHaveBeenLastCalledWith('/owner/deals?range=last-month&q=TestBrand'),
    );
  });

  it("says when a deal's Razorpay fee could not be loaded", async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': list([
        row({ razorpayFeePaise: null, netPaise: null, razorpayFeeUnavailable: true }),
      ]),
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    const table = await screen.findByRole('region', { name: 'Deals table' });
    const fee = table.querySelector('td[data-label="Razorpay fee"]')!;
    const net = table.querySelector('td[data-label="Net"]')!;
    expect(fee).toHaveTextContent('Razorpay data could not be loaded');
    expect(net).toHaveTextContent('Razorpay data could not be loaded');
    expect(fee).not.toHaveTextContent('₹');
  });

  it('says when there are no deals at all', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': list([]),
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(await screen.findByText('No deals yet')).toBeInTheDocument();
  });

  it('pages with Next and Previous over the cursor', async () => {
    const api = mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': (_body: unknown, init: RequestInit) => {
        void init;
        const last = dealQueries(api.fetchMock).at(-1)!;
        return json(
          200,
          last.get('cursor') === 'CURSOR2'
            ? list([DRAFT], { total: 26 })
            : list([row()], { nextCursor: 'CURSOR2', total: 26 }),
        );
      },
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(await screen.findByText('Test kurta reel')).toBeInTheDocument();
    expect(screen.getByText('26 deals')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('VS3H8D2Q')).toBeInTheDocument();
    expect(dealQueries(api.fetchMock).at(-1)!.get('cursor')).toBe('CURSOR2');

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Test kurta reel')).toBeInTheDocument();
  });

  it('hides a deal from the totals and reloads the deals and the money', async () => {
    let items = [row()];
    const api = mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': () => json(200, list(items)),
      [`POST /owner/deals/${DEAL_ID}/hide`]: () => {
        items = [];
        return json(200, { ok: true });
      },
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    const calls = (path: string) =>
      api.fetchMock.mock.calls.filter(([input]) => String(input).includes(path)).length;
    await screen.findByRole('region', { name: 'Deal funnel' });
    await waitFor(() => expect(calls('/owner/funnel')).toBeGreaterThan(0));
    const funnelBefore = calls('/owner/funnel');
    fireEvent.click(await screen.findByRole('button', { name: 'Hide from totals: VS7K2M9P' }));
    expect(await screen.findByText('No deals yet')).toBeInTheDocument();
    expect(api.called(`POST /owner/deals/${DEAL_ID}/hide`)).toHaveLength(1);
    // The funnel leaves the hidden deal out too, so it loads again.
    await waitFor(() => expect(calls('/owner/funnel')).toBeGreaterThan(funnelBefore));
  });

  it('greys out a hidden deal and Show again brings it back', async () => {
    setSearch('hidden=true');
    let hidden = true;
    const api = mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': () =>
        json(200, list([row({ hidden, hiddenAt: hidden ? '2026-10-08T05:00:00.000Z' : null })])),
      [`POST /owner/deals/${DEAL_ID}/unhide`]: () => {
        hidden = false;
        return json(200, { ok: true });
      },
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    const button = await screen.findByRole('button', { name: 'Show again: VS7K2M9P' });
    expect(button.closest('tr')).toHaveClass('owner-row-hidden');

    fireEvent.click(button);
    const hide = await screen.findByRole('button', { name: 'Hide from totals: VS7K2M9P' });
    expect(hide.closest('tr')).not.toHaveClass('owner-row-hidden');
    expect(api.called(`POST /owner/deals/${DEAL_ID}/unhide`)).toHaveLength(1);
  });

  it('says when hiding fails and keeps the row', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': list([row()]),
      [`POST /owner/deals/${DEAL_ID}/hide`]: apiError(500, 'INTERNAL', 'Something went wrong'),
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide from totals: VS7K2M9P' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Test kurta reel')).toBeInTheDocument();
  });

  it('shows a load error for the deals with Try again', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': apiError(500, 'INTERNAL', 'Something went wrong'),
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(await screen.findByText('We could not load the deals')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0);
  });
});

function detail(over: Partial<OwnerDealDetailResponse> = {}): OwnerDealDetailResponse {
  return {
    kind: 'ALL',
    deal: row(),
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

const SETTLEMENT = {
  id: 'setl_TEST0001',
  amountPaise: 1_234_500,
  feesPaise: 0,
  taxPaise: 0,
  status: 'processed',
  utr: 'UTRTEST0001',
  createdAt: '2026-10-08T05:00:00.000Z',
};

describe('/owner settlements', () => {
  function render(settlements: unknown) {
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': list([]),
      'GET /owner/settlements': settlements,
    });
    renderWithProviders(<OwnerPage tab="money" />);
  }

  it('lists the latest settlements with the date, amount, fees, status and UTR', async () => {
    render({
      settlements: [
        SETTLEMENT,
        { ...SETTLEMENT, id: 'setl_TEST0002', status: 'created', utr: null, amountPaise: 50_000 },
      ],
    });
    const table = await screen.findByRole('region', { name: 'Settlements table' });
    expect(
      screen.getByText(
        'The latest 10 transfers from Razorpay to the bank account. A transfer covers many payments, so the date range and hidden deals do not apply.',
      ),
    ).toBeInTheDocument();
    const [first, second] = within(table).getAllByRole('row').slice(1);
    const cell = (r: HTMLElement, label: string) => r.querySelector(`td[data-label="${label}"]`)!;
    expect(cell(first!, 'Date')).toHaveTextContent('8 Oct 2026');
    expect(cell(first!, 'Amount')).toHaveTextContent('₹12,345.00');
    expect(cell(first!, 'Fees')).toHaveTextContent('₹0.00');
    expect(cell(first!, 'Status')).toHaveTextContent('Processed');
    expect(cell(first!, 'Bank reference (UTR)')).toHaveTextContent('UTRTEST0001');
    expect(cell(second!, 'Status')).toHaveTextContent('Created');
    expect(cell(second!, 'Bank reference (UTR)')).toHaveTextContent('None yet');
  });

  it('says when there are no settlements', async () => {
    render({ settlements: [] });
    expect(await screen.findByText('No settlements yet')).toBeInTheDocument();
  });

  it('says Razorpay data could not be loaded when the settlements are missing', async () => {
    render({ settlements: null });
    const section = (await screen.findByRole('heading', { name: 'Settlements' })).closest(
      'section',
    )!;
    expect(
      await within(section).findByText('Razorpay data could not be loaded'),
    ).toBeInTheDocument();
  });
});

describe('/owner/deals/<id>', () => {
  it('shows a barter deal with no advance and only the masked address', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      [`GET /owner/deals/${DEAL_ID}`]: detail({
        deal: row({
          kind: 'BARTER_PRODUCTS',
          creatorAmountPaise: 0,
          advancePaise: 0,
          finalPaise: 0,
          advancePaidAt: null,
          invoices: [],
        }),
        directPayments: [],
        shippingAddress: {
          entered: true,
          masked: { recipientInitials: 'A. K.', city: 'Pune', state: 'Maharashtra' },
        },
      }),
    });
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);

    expect(await screen.findByText('A. K., Pune, Maharashtra')).toBeInTheDocument();
    const facts = screen.getByText('Net to ValueSkins', { selector: 'dt' }).closest('dl')!;
    expect(facts).toHaveTextContent('Deal typeBarter deal, Products shipped');
    expect(facts).toHaveTextContent('Money for the creatorNone');
    expect(facts).not.toHaveTextContent(/Advance|Final/);
  });

  it('shows every section, read only, with masked UPI IDs', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      [`GET /owner/deals/${DEAL_ID}`]: detail(),
    });
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);

    expect(await screen.findByRole('heading', { name: 'Test kurta reel' })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Deal' })).toBeInTheDocument();
    expect(screen.getByText('Test Brand Private Limited')).toBeInTheDocument();
    const facts = screen.getByText('Net to ValueSkins', { selector: 'dt' }).closest('dl')!;
    expect(facts).toHaveTextContent('Razorpay fee₹20.89');
    expect(facts).toHaveTextContent('Net to ValueSkins₹729.11');
    expect(screen.getByText('29ABCDE1234F1Z5')).toBeInTheDocument();
    expect(screen.getByText(/VS-PR\/2026-27\/000045/)).toBeInTheDocument();
    expect(screen.getAllByText('VS/2026-27/000123').length).toBeGreaterThan(0);
    expect(screen.getByText('order_TESTORDER01')).toBeInTheDocument();
    // The UPI records: masked UPI IDs, the references and the reason a payment was not received.
    expect(screen.getAllByText('te•••@okfakebank').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/test@okfakebank/);
    expect(screen.getByText(/412345678901/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing arrived in my account\./)).toBeInTheDocument();
    expect(screen.getByText('Not received')).toBeInTheDocument();
    // Content links, disputes and emails.
    expect(
      screen.getByRole('link', { name: 'https://www.instagram.com/reel/TESTREEL01/' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Latest')).toBeInTheDocument();
    expect(screen.getByText('Cannot shoot before the deadline')).toBeInTheDocument();
    expect(screen.getByText('The deadline was moved by a week.')).toBeInTheDocument();
    expect(screen.getByText('ValueSkins fee paid: Test kurta reel')).toBeInTheDocument();
    expect(screen.getByText('Your fee is paid. The tax invoice is attached.')).toBeInTheDocument();

    // No actions: nothing to cancel, resolve, resend or hide here, and no link into admin.
    for (const name of [/Cancel/, /Resolve/, /Resend/, /Hide from totals/, /Confirm/]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(document.querySelector('a[href^="/admin"]')).toBeNull();
  });

  it('opens the drawer on the Deals tab, behind the table, and Escape closes it keeping the range', async () => {
    setSearch('range=last-month');
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/deals': list([row()]),
      [`GET /owner/deals/${DEAL_ID}`]: detail(),
    });
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    const dialog = await screen.findByRole('dialog', { name: 'Deal' });
    expect(screen.getByRole('heading', { level: 1, name: 'Deals' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Deals table' })).toBeInTheDocument();
    await waitFor(() => expect(dialog).toHaveFocus());
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(nav.replace).toHaveBeenCalledWith('/owner/deals?range=last-month');
  });

  it('links a deal in the table to its drawer address with the range and filters', async () => {
    setSearch('range=last-month&status=COMPLETED');
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      'GET /owner/deals': list([row()]),
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    const link = await screen.findByRole('link', { name: 'VS7K2M9P' });
    expect(link).toHaveAttribute(
      'href',
      `/owner/deals/${DEAL_ID}?range=last-month&status=COMPLETED`,
    );
  });

  it('keeps every section open on a phone, with its heading', async () => {
    const phone = (query: string) => ({
      matches: query.includes('max-width: 767px'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal('matchMedia', phone);
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      [`GET /owner/deals/${DEAL_ID}`]: detail(),
    });
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    await screen.findByRole('heading', { name: 'Test kurta reel' });
    for (const name of [
      'Fee payment',
      'UPI records',
      'Content links',
      'Disputes',
      'Emails',
      'Activity',
    ]) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
    expect(document.querySelector('.fold-btn')).toBeNull();
  });

  it('says when the deal is hidden from the totals', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      [`GET /owner/deals/${DEAL_ID}`]: detail({
        deal: row({ hidden: true, hiddenAt: '2026-10-08T05:00:00.000Z' }),
      }),
    });
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    expect(await screen.findByText('Hidden from totals')).toBeInTheDocument();
  });

  it('shows a load error for an unknown deal', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      ...OWNER_PEOPLE_EMPTY,
      [`GET /owner/deals/${DEAL_ID}`]: apiError(404, 'NOT_FOUND', 'Not found'),
    });
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    expect(await screen.findByText('We could not load this deal')).toBeInTheDocument();
  });

  it('goes to /owner/login without an owner session', async () => {
    mockApi({
      'GET /owner/me': apiError(401, 'UNAUTHENTICATED', 'Owner login required'),
    });
    renderWithProviders(<OwnerPage tab="deals" dealId={DEAL_ID} />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/owner/login'));
  });
});
