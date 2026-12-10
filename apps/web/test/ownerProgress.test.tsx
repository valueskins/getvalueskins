import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnerHealthResponse } from '@valueskins/shared';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, mockApi } from './helpers/api';
import { nav, setSearch } from './helpers/nav';
import { OWNER_PEOPLE_EMPTY } from './helpers/ownerPeople';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');
const EMPTY_MONEY = { range: { from: null, to: null }, cards: { paidDeals: 0 }, months: [] };
const NO_DEALS = { items: [], nextCursor: null, total: 0 };

const HEALTH: OwnerHealthResponse = {
  kind: 'ALL',
  range: { from: null, to: null },
  openDisputes: {
    total: 1,
    rows: [
      {
        dealId: 'd-dispute',
        shortId: 'VSDISP01',
        subject: 'Content never arrived',
        raisedAt: '2026-10-01T05:00:00.000Z',
      },
    ],
  },
  failedPayments: {
    total: 12,
    rows: [
      {
        dealId: 'd-pay',
        shortId: 'VSPAY001',
        amountPaise: 88_500,
        reason: 'Card declined',
        failedAt: '2026-10-02T05:00:00.000Z',
      },
    ],
  },
  notReceived: {
    total: 1,
    rows: [
      {
        dealId: 'd-nr',
        shortId: 'VSNR0001',
        stage: 'FINAL',
        amountPaise: 647_500,
        reason: 'Nothing arrived',
        markedAt: '2026-10-03T05:00:00.000Z',
      },
    ],
  },
  failedEmails: {
    total: 3,
    byProvider: [
      { provider: 'resend', count: 2 },
      { provider: null, count: 1 },
    ],
    rows: [
      {
        id: 'e1',
        dealId: 'd-mail',
        shortId: 'VSMAIL01',
        template: 'DEAL_CONFIRMED',
        provider: 'resend',
        createdAt: '2026-10-04T05:00:00.000Z',
      },
      {
        id: 'e2',
        dealId: null,
        shortId: null,
        template: 'EMAIL_SIGN_IN_CODE',
        provider: null,
        createdAt: '2026-10-04T06:00:00.000Z',
      },
    ],
  },
  webhooks: {
    withError: 1,
    neverProcessed: 1,
    rows: [
      {
        id: 'evt_1',
        eventType: 'payment.captured',
        state: 'ERROR',
        receivedAt: '2026-10-05T05:00:00.000Z',
      },
      {
        id: 'evt_2',
        eventType: 'order.paid',
        state: 'NOT_PROCESSED',
        receivedAt: '2026-10-05T06:00:00.000Z',
      },
    ],
  },
  shippingOverdue: { total: 0, rows: [] },
  productsNotReceived: { total: 0, rows: [] },
  returnsNotReceived: { total: 0, rows: [] },
  addressMissing: { total: 0, rows: [] },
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

const NO_PROBLEMS: OwnerHealthResponse = {
  ...HEALTH,
  openDisputes: { total: 0, rows: [] },
  failedPayments: { total: 0, rows: [] },
  notReceived: { total: 0, rows: [] },
  failedEmails: { total: 0, byProvider: [], rows: [] },
  webhooks: { withError: 0, neverProcessed: 0, rows: [] },
};

const BARTER_ROW = {
  dealId: 'd-ship',
  shortId: 'VSSHIP01',
  title: 'Serum unboxing',
  brandUsername: 'glowbrand',
  creatorUsername: 'glowcreator',
  startedAt: '2026-10-06T18:29:59.000Z',
};

/** The card of one check with a problem, by its heading. */
function check(name: string): HTMLElement {
  return screen
    .getByRole('heading', { name: new RegExp(`^${name}`), level: 2 })
    .closest('section')!;
}

describe('/owner platform health', () => {
  it('shows one large All clear card and every check ticked at 0 when nothing is wrong', async () => {
    mock({ 'GET /owner/health': NO_PROBLEMS });
    renderWithProviders(<OwnerPage tab="health" />);
    const clear = await screen.findByRole('region', { name: 'All clear' });
    const items = within(clear).getAllByRole('listitem');
    expect(items.map((li) => li.textContent?.replace('✓', '').replace(/0$/, ''))).toEqual([
      'Open disputes',
      'Failed fee payments',
      'Not received payments',
      'Failed emails',
      'Webhook errors',
      'Webhook events not processed',
      'Shipping overdue',
      'Products not received',
      'Returns not received back',
      'Address missing after a day',
    ]);
    for (const li of items) expect(li).toHaveTextContent(/0$/);
    // Nothing else is drawn.
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText(/other checks? (is|are) fine/)).toBeNull();
  });

  it('shows only the barter checks with a problem, and the other checks as one line', async () => {
    mock({
      'GET /owner/health': {
        ...NO_PROBLEMS,
        shippingOverdue: { total: 1, rows: [BARTER_ROW] },
        addressMissing: {
          total: 3,
          rows: [{ ...BARTER_ROW, dealId: 'd-addr', shortId: 'VSADDR01' }],
        },
      },
    });
    renderWithProviders(<OwnerPage tab="health" />);
    const shipping = await waitFor(() => check('Shipping overdue'));
    expect(shipping).toHaveTextContent('Serum unboxing');
    expect(shipping).toHaveTextContent('@glowbrand to @glowcreator');
    expect(shipping).toHaveTextContent('6 Oct 2026');
    const address = check('Address missing after a day');
    expect(address).toHaveTextContent('Showing the newest 1 of 3.');
    expect(screen.getByText('8 other checks are fine')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'All clear' })).toBeNull();
    expect(screen.queryByRole('heading', { name: /^Open disputes/ })).toBeNull();

    fireEvent.click(within(shipping).getByRole('row', { name: 'Open deal VSSHIP01' }));
    expect(nav.push).toHaveBeenLastCalledWith('/owner/deals/d-ship');
  });

  it('shows each check with a problem, its rows and links to the deals, for mixed problems', async () => {
    setSearch('kind=PAID');
    mock({
      'GET /owner/health': {
        ...HEALTH,
        returnsNotReceived: {
          total: 1,
          rows: [{ ...BARTER_ROW, dealId: 'd-ret', shortId: 'VSRET001' }],
        },
      },
    });
    renderWithProviders(<OwnerPage tab="health" />);
    const dispute = await waitFor(() => check('Open disputes'));
    expect(dispute).toHaveTextContent('1');
    expect(dispute).toHaveTextContent('Content never arrived');
    fireEvent.click(within(dispute).getByRole('row', { name: 'Open deal VSDISP01' }));
    expect(nav.push).toHaveBeenLastCalledWith('/owner/deals/d-dispute?kind=PAID');

    const payments = check('Failed fee payments');
    expect(payments).toHaveTextContent('12');
    expect(payments).toHaveTextContent('₹885.00');
    expect(payments).toHaveTextContent('Card declined');
    expect(payments).toHaveTextContent('Showing the newest 1 of 12.');

    const notReceived = check('Not received payments');
    expect(notReceived).toHaveTextContent('Final');
    expect(notReceived).toHaveTextContent('₹6,475.00');
    expect(notReceived.querySelector('.money-creator.owner-creator-dot')).not.toBeNull();

    const emails = check('Failed emails');
    expect(emails).toHaveTextContent('By provider: Resend 2, Not recorded 1');
    expect(within(emails).getByRole('link', { name: 'VSMAIL01' })).toHaveAttribute(
      'href',
      '/owner/deals/d-mail?kind=PAID',
    );
    expect(emails).toHaveTextContent('Deal confirmed');
    expect(emails).toHaveTextContent('No deal');

    const errors = check('Webhook errors');
    expect(errors).toHaveTextContent('evt_1');
    expect(errors).not.toHaveTextContent('evt_2');
    const notProcessed = check('Webhook events not processed');
    expect(notProcessed).toHaveTextContent('evt_2');
    expect(notProcessed).not.toHaveTextContent('payload');
    fireEvent.focus(within(errors).getByRole('button', { name: 'About Webhook errors' }));
    expect(await within(errors).findByRole('tooltip')).toHaveTextContent('All deal types');

    expect(check('Returns not received back')).toHaveTextContent('VSRET001');
    expect(screen.getByText('3 other checks are fine')).toBeInTheDocument();
  });

  it('sends the range from the page URL', async () => {
    setSearch('range=custom&from=2026-09-01&to=2026-09-30');
    const api = mock();
    renderWithProviders(<OwnerPage tab="health" />);
    await screen.findByRole('region', { name: 'All clear' });
    expect(queries(api.fetchMock, '/owner/health')).toEqual(['?from=2026-09-01&to=2026-09-30']);
  });

  it('shows a placeholder while loading and a load error with Try again', async () => {
    mock({ 'GET /owner/health': () => new Promise<Response>(() => {}) });
    const first = renderWithProviders(<OwnerPage tab="health" />);
    expect(await screen.findByLabelText('Loading platform health')).toBeInTheDocument();
    first.unmount();

    mock({ 'GET /owner/health': apiError(500, 'INTERNAL', 'Failed') });
    renderWithProviders(<OwnerPage tab="health" />);
    expect(await screen.findByText('We could not load platform health')).toBeInTheDocument();
  });
});
