import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnerFunnelResponse, OwnerLeaderboardsResponse } from '@valueskins/shared';
import OwnerPage from '@/app/owner/page';
import { apiError, mockApi } from './helpers/api';
import { setSearch } from './helpers/nav';
import { OWNER_PEOPLE_EMPTY } from './helpers/ownerPeople';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');
const EMPTY_MONEY = { range: { from: null, to: null }, cards: { paidDeals: 0 }, months: [] };
const NO_DEALS = { items: [], nextCursor: null, total: 0 };

const STAGES = [
  ['DRAFTED', 'Drafted', 10, null],
  ['PUBLISHED', 'Published', 8, 80],
  ['APPLIED', 'Got at least one application', 6, 75],
  ['CONFIRMED', 'Confirmed', 5, 83],
  ['FEE_PAID', 'Fee paid', 4, 80],
  ['ADVANCE_CONFIRMED', 'Advance confirmed', 3, 75],
  ['CONTENT_UPLOADED', 'Content uploaded', 3, 100],
  ['APPROVED', 'Approved', 2, 67],
  ['COMPLETED', 'Completed', 2, 100],
] as const;

const FUNNEL: OwnerFunnelResponse = {
  range: { from: null, to: null },
  stages: STAGES.map(([key, label, count, conversionPercent]) => ({
    key,
    label,
    count,
    conversionPercent,
  })),
  cancelled: {
    total: 3,
    byStage: [
      { key: 'CONFIRMED', label: 'Confirmed, fee not paid', count: 2 },
      { key: 'UNKNOWN', label: 'Unknown', count: 1 },
    ],
  },
  averages: {
    applicationsPerPublishedDeal: 1.5,
    revisionRequestsPerDeal: null,
    daysBetweenStages: [
      { from: 'DRAFTED', to: 'PUBLISHED', days: 1, deals: 8 },
      { from: 'PUBLISHED', to: 'APPLIED', days: 2.5, deals: 6 },
      { from: 'APPLIED', to: 'CONFIRMED', days: null, deals: 0 },
    ],
  },
};

const BOARDS: OwnerLeaderboardsResponse = {
  range: { from: null, to: null },
  brandsBySpend: [
    { rank: 1, id: 'b1', username: 'bigbrand', amountPaise: 5_000_000 },
    { rank: 2, id: 'b2', username: 'smallbrand', amountPaise: 1_000_000 },
  ],
  brandsByDeals: [
    { rank: 1, id: 'b2', username: 'smallbrand', count: 3 },
    { rank: 1, id: 'b1', username: 'bigbrand', count: 3 },
  ],
  creatorsByEarnings: [
    { rank: 1, id: 'c1', username: 'topcreator', amountPaise: 4_925_000 },
    { rank: 2, id: 'c2', username: null, amountPaise: 925_000 },
  ],
  creatorsByCompletedDeals: [{ rank: 1, id: 'c1', username: 'topcreator', count: 2 }],
  citiesByCompletedDeals: [{ rank: 1, city: 'Pune', count: 3 }],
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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('/owner deal funnel', () => {
  it('shows each stage with its count and conversion, the cancelled split and the averages', async () => {
    mock({ 'GET /owner/funnel': FUNNEL });
    renderWithProviders(<OwnerPage />);
    const section = await screen.findByRole('region', { name: 'Deal funnel' });
    const table = await within(section).findByRole('region', { name: 'Deal funnel table' });

    const published = within(table).getByRole('rowheader', { name: 'Published' }).closest('tr')!;
    expect(published.querySelector('td[data-label="Deals"]')).toHaveTextContent('8');
    expect(published.querySelector('td[data-label="Of the stage before"]')).toHaveTextContent(
      '80%',
    );
    const drafted = within(table).getByRole('rowheader', { name: 'Drafted' }).closest('tr')!;
    expect(drafted.querySelector('td[data-label="Of the stage before"]')).toHaveTextContent('-');

    const cancelled = within(section).getByRole('region', { name: 'Cancelled deals table' });
    expect(within(cancelled).getByText('Confirmed, fee not paid')).toBeInTheDocument();
    expect(within(cancelled).getByText('Unknown')).toBeInTheDocument();
    expect(within(cancelled).getByText('All cancelled deals').closest('tr')).toHaveTextContent('3');

    expect(
      within(section).getByText('Applications per published deal').closest('.owner-card'),
    ).toHaveTextContent('1.5');
    expect(
      within(section).getByText('Revision requests per deal').closest('.owner-card'),
    ).toHaveTextContent('No deals yet');
    const days = within(section).getByRole('region', { name: 'Days between stages table' });
    expect(within(days).getByText('2.5 days')).toBeInTheDocument();
    expect(within(days).getByText('1 day')).toBeInTheDocument();
    expect(within(days).getByText('No deals yet')).toBeInTheDocument();
  });

  it('says so when no deal was created in the range, and sends the range', async () => {
    setSearch('range=custom&from=2026-10-01&to=2026-10-05');
    const api = mock({
      'GET /owner/funnel': {
        ...FUNNEL,
        stages: FUNNEL.stages.map((s) => ({ ...s, count: 0, conversionPercent: null })),
      },
    });
    renderWithProviders(<OwnerPage />);
    const section = await screen.findByRole('region', { name: 'Deal funnel' });
    expect(await within(section).findByText('No deals were created in this range')).toBeVisible();
    const calls = api.fetchMock.mock.calls
      .map(([input]) => String(input))
      .filter((url) => url.includes('/owner/funnel'));
    expect(calls[0]).toContain('from=2026-10-01');
    expect(calls[0]).toContain('to=2026-10-05');
  });

  it('shows an error with a retry', async () => {
    mock({ 'GET /owner/funnel': apiError(500, 'SERVER_ERROR', 'Something went wrong') });
    renderWithProviders(<OwnerPage />);
    const section = await screen.findByRole('region', { name: 'Deal funnel' });
    expect(await within(section).findByText('We could not load the deal funnel')).toBeVisible();
    expect(within(section).getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});

describe('/owner leaderboards', () => {
  it('ranks each list, with money in the right places and links into the people lists', async () => {
    setSearch('range=custom&from=2026-10-01&to=2026-10-05');
    mock({ 'GET /owner/leaderboards': BOARDS });
    renderWithProviders(<OwnerPage />);
    const section = await screen.findByRole('region', { name: 'Leaderboards' });
    const spend = await within(section).findByRole('region', { name: 'Top brands by spend table' });
    const row = within(spend).getByRole('link', { name: '@bigbrand' }).closest('tr')!;
    expect(row.querySelector('td[data-label="Rank"]')).toHaveTextContent('1');
    expect(row.querySelector('td[data-label="Amount"]')).toHaveTextContent('₹50,000.00');
    const href = within(spend).getByRole('link', { name: '@bigbrand' }).getAttribute('href')!;
    expect(href).toContain('bq=bigbrand');
    expect(href).toContain('from=2026-10-01');
    expect(href.endsWith('#owner-brands-heading')).toBe(true);

    const earnings = within(section).getByRole('region', {
      name: 'Top creators by earnings table',
    });
    expect(
      within(earnings).getByRole('link', { name: '@topcreator' }).getAttribute('href'),
    ).toContain('cq=topcreator');
    expect(
      within(earnings)
        .getByRole('link', { name: '@topcreator' })
        .closest('tr')!
        .querySelector('td[data-label="Amount"]'),
    ).toHaveTextContent('₹49,250.00');

    const cities = within(section).getByRole('region', {
      name: 'Top creator cities by completed deals table',
    });
    expect(within(cities).getByRole('link', { name: 'Pune' }).getAttribute('href')).toContain(
      'city=Pune',
    );
  });

  it('shows a deleted person without a link, and equal ranks as they come', async () => {
    mock({ 'GET /owner/leaderboards': BOARDS });
    renderWithProviders(<OwnerPage />);
    const section = await screen.findByRole('region', { name: 'Leaderboards' });
    const earnings = await within(section).findByRole('region', {
      name: 'Top creators by earnings table',
    });
    const deleted = within(earnings).getByText('Deleted user');
    expect(deleted.closest('a')).toBeNull();
    const deals = within(section).getByRole('region', { name: 'Top brands by deals table' });
    const ranks = within(deals)
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.querySelector('td[data-label="Rank"]')?.textContent);
    expect(ranks).toEqual(['1', '1']);
  });

  it('says so for an empty list and shows an error with a retry', async () => {
    mock({
      'GET /owner/leaderboards': {
        ...BOARDS,
        brandsBySpend: [],
        brandsByDeals: [],
      },
    });
    const { unmount } = renderWithProviders(<OwnerPage />);
    const section = await screen.findByRole('region', { name: 'Leaderboards' });
    expect((await within(section).findAllByText('No brand paid a fee in this range')).length).toBe(
      2,
    );
    unmount();

    mock({ 'GET /owner/leaderboards': apiError(500, 'SERVER_ERROR', 'Something went wrong') });
    renderWithProviders(<OwnerPage />);
    const failed = await screen.findByRole('region', { name: 'Leaderboards' });
    expect(await within(failed).findByText('We could not load the leaderboards')).toBeVisible();
  });
});
