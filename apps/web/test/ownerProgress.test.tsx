import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnerHealthResponse, OwnerInProgressResponse } from '@valueskins/shared';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, mockApi } from './helpers/api';
import { setSearch } from './helpers/nav';
import { OWNER_PEOPLE_EMPTY } from './helpers/ownerPeople';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');
const EMPTY_MONEY = { range: { from: null, to: null }, cards: { paidDeals: 0 }, months: [] };
const NO_DEALS = { items: [], nextCursor: null, total: 0 };

const DEAL = {
  id: '0190a1b2-0000-7000-8000-0000000000d1',
  shortId: 'VS7K2M9P',
  title: 'Test kurta reel',
  status: 'COMMISSION_PAID' as const,
  brandUsername: 'testbrand',
  creatorUsername: 'testcreator',
  owedPaise: 925_000,
  daysInStage: 5,
};

const PROGRESS: OwnerInProgressResponse = {
  kind: 'ALL',
  groups: [
    {
      key: 'ADVANCE_DUE',
      count: 2,
      owedPaise: 1_850_000,
      deals: [DEAL, { ...DEAL, id: 'second', shortId: 'VS3H8D2Q', daysInStage: 1 }],
    },
    { key: 'ADVANCE_RECORDED', count: 0, owedPaise: 0, deals: [] },
    { key: 'ADVANCE_PAID', count: 0, owedPaise: 0, deals: [] },
    { key: 'CONTENT', count: 0, owedPaise: 0, deals: [] },
    { key: 'FINAL_DUE', count: 0, owedPaise: 0, deals: [] },
    { key: 'FINAL_RECORDED', count: 0, owedPaise: 0, deals: [] },
    { key: 'DISPUTED', count: 0, owedPaise: 0, deals: [] },
  ],
  totalCount: 2,
  totalOwedPaise: 1_850_000,
};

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

describe('/owner money in progress', () => {
  it('says it is right now, shows the total and a table for each group with links to the deals', async () => {
    const api = mock({ 'GET /owner/in-progress': PROGRESS });
    renderWithProviders(<OwnerPage tab="money" />);
    const section = await screen.findByRole('region', { name: 'Money in progress' });
    await within(section).findByText('Still owed to creators');
    expect(
      within(section).getByText(/Right now, so the date range does not apply/),
    ).toBeInTheDocument();

    const total = within(section).getByText('Still owed to creators').closest('.owner-card')!;
    expect(total).toHaveTextContent('₹18,500.00');
    expect(within(section).getByText('Deals in progress').closest('.owner-card')).toHaveTextContent(
      '2',
    );

    const table = within(section).getByRole('region', { name: 'Advance due table' });
    const link = within(table).getByRole('link', { name: 'VS7K2M9P' });
    expect(link).toHaveAttribute('href', '/owner/deals/0190a1b2-0000-7000-8000-0000000000d1');
    const row = link.closest('tr')!;
    expect(row.querySelector('td[data-label="Brand"]')).toHaveTextContent('@testbrand');
    expect(row.querySelector('td[data-label="Creator"]')).toHaveTextContent('@testcreator');
    expect(row.querySelector('td[data-label="Still owed"]')).toHaveTextContent('₹9,250.00');
    expect(row.querySelector('td[data-label="Days in this stage"]')).toHaveTextContent('5 days');
    const second = within(table).getByRole('link', { name: 'VS3H8D2Q' }).closest('tr')!;
    expect(second.querySelector('td[data-label="Days in this stage"]')).toHaveTextContent('1 day');

    for (const name of ['Advance recorded, not yet confirmed', 'Disputed']) {
      expect(within(section).getByRole('heading', { name })).toBeInTheDocument();
    }
    expect(within(section).getAllByText('None')).toHaveLength(6);
    // The range plays no part: the request has no query.
    expect(queries(api.fetchMock, '/owner/in-progress')).toEqual(['']);
  });

  it('says how many are shown when a group is longer than the list', async () => {
    mock({
      'GET /owner/in-progress': {
        ...PROGRESS,
        groups: [{ ...PROGRESS.groups[0]!, count: 52, deals: [DEAL] }, ...PROGRESS.groups.slice(1)],
      },
    });
    renderWithProviders(<OwnerPage tab="money" />);
    expect(
      await screen.findByText(/Showing the 1 that have waited longest, of 52/),
    ).toBeInTheDocument();
  });

  it('says when nothing is owed', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="money" />);
    expect(await screen.findByText('Nothing is owed right now')).toBeInTheDocument();
  });

  it('shows placeholders while loading and a load error with Try again', async () => {
    mock({ 'GET /owner/in-progress': () => new Promise<Response>(() => {}) });
    const first = renderWithProviders(<OwnerPage tab="money" />);
    expect(await screen.findByLabelText('Loading money in progress')).toBeInTheDocument();
    first.unmount();

    mock({ 'GET /owner/in-progress': apiError(500, 'INTERNAL', 'Failed') });
    renderWithProviders(<OwnerPage tab="money" />);
    expect(await screen.findByText('We could not load money in progress')).toBeInTheDocument();
  });
});

describe('/owner platform health', () => {
  it('shows each count and each list, with links to the deals where there is one', async () => {
    mock({ 'GET /owner/health': HEALTH });
    renderWithProviders(<OwnerPage tab="health" />);
    const section = await screen.findByRole('region', { name: 'Platform health' });
    await within(section).findByText('Open disputes', { selector: 'dt' });
    const card = (label: string) =>
      within(section).getByText(label, { selector: 'dt' }).closest('.owner-card')!;
    expect(card('Open disputes')).toHaveTextContent('1');
    expect(card('Failed fee payments')).toHaveTextContent('12');
    expect(card('Marked Not received')).toHaveTextContent('1');
    expect(card('Failed emails')).toHaveTextContent('3');
    expect(card('Webhook events with an error')).toHaveTextContent('1');
    expect(card('Webhook events never processed')).toHaveTextContent('1');

    const dispute = within(section).getByRole('region', { name: 'Open disputes table' });
    expect(within(dispute).getByRole('link', { name: 'VSDISP01' })).toHaveAttribute(
      'href',
      '/owner/deals/d-dispute',
    );
    expect(dispute).toHaveTextContent('Content never arrived');

    const payments = within(section).getByRole('region', { name: 'Failed fee payments table' });
    expect(payments).toHaveTextContent('₹885.00');
    expect(payments).toHaveTextContent('Card declined');
    expect(section).toHaveTextContent('Showing the newest 1 of 12.');

    const notReceived = within(section).getByRole('region', {
      name: 'Payments marked Not received table',
    });
    expect(notReceived).toHaveTextContent('Final');
    expect(notReceived).toHaveTextContent('₹6,475.00');

    const providers = within(section).getByRole('region', { name: 'Failed emails by provider' });
    expect(providers).toHaveTextContent('Resend');
    expect(providers).toHaveTextContent('Not recorded');
    const emails = within(section).getByRole('region', { name: 'Failed emails table' });
    expect(within(emails).getByRole('link', { name: 'VSMAIL01' })).toHaveAttribute(
      'href',
      '/owner/deals/d-mail',
    );
    expect(emails).toHaveTextContent('Deal confirmed');
    expect(emails).toHaveTextContent('No deal');

    const webhooks = within(section).getByRole('region', { name: 'Webhook events table' });
    expect(webhooks).toHaveTextContent('Error');
    expect(webhooks).toHaveTextContent('Never processed');
    expect(webhooks).not.toHaveTextContent('payload');
  });

  it('says the dates and what is always now, and sends the range from the page URL', async () => {
    setSearch('range=custom&from=2026-09-01&to=2026-09-30');
    const api = mock();
    renderWithProviders(<OwnerPage tab="health" />);
    const section = await screen.findByRole('region', { name: 'Platform health' });
    expect(within(section).getByText(/Open disputes are always right now/)).toBeInTheDocument();
    await waitFor(() =>
      expect(queries(api.fetchMock, '/owner/health')).toEqual(['?from=2026-09-01&to=2026-09-30']),
    );
  });

  it('shows no list when everything is zero', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="health" />);
    const section = await screen.findByRole('region', { name: 'Platform health' });
    await within(section).findByText('Open disputes', { selector: 'dt' });
    expect(within(section).queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows placeholders while loading and a load error with Try again', async () => {
    mock({ 'GET /owner/health': () => new Promise<Response>(() => {}) });
    const first = renderWithProviders(<OwnerPage tab="health" />);
    expect(await screen.findByLabelText('Loading platform health')).toBeInTheDocument();
    first.unmount();

    mock({ 'GET /owner/health': apiError(500, 'INTERNAL', 'Failed') });
    renderWithProviders(<OwnerPage tab="health" />);
    expect(await screen.findByText('We could not load platform health')).toBeInTheDocument();
  });
});
