import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, mockApi } from './helpers/api';
import { setSearch } from './helpers/nav';
import { OWNER_PEOPLE_EMPTY } from './helpers/ownerPeople';
import { NO_ATTENTION, summary } from './helpers/ownerOverview';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');
const NO_DEALS = { items: [], nextCursor: null, total: 0 };
const CSV = () => new Response('﻿A,B\r\n1,2\r\n', { headers: { 'Content-Type': 'text/csv' } });

const saved: Array<{ name: string; blob: Blob }> = [];

function mock(over: Record<string, unknown> = {}) {
  return mockApi({
    'GET /owner/me': { ok: true },
    ...OWNER_PEOPLE_EMPTY,
    'GET /owner/summary': summary(),
    'GET /owner/attention': NO_ATTENTION,
    'GET /owner/deals': NO_DEALS,
    'GET /owner/settlements': { settlements: [] },
    'GET /owner/export/deals': CSV,
    'GET /owner/export/months': CSV,
    'GET /owner/export/creators': CSV,
    'GET /owner/export/brands': CSV,
    ...over,
  });
}

/** The URL of the last request to `path`, after /api. */
function lastUrl(fetchMock: ReturnType<typeof mockApi>['fetchMock'], path: string): URL {
  const urls = fetchMock.mock.calls
    .map(([input]) => new URL(String(input), 'http://localhost'))
    .filter((u) => u.pathname.endsWith(path));
  return urls.at(-1)!;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  saved.length = 0;
  let pending: Blob | null = null;
  URL.createObjectURL = (blob: Blob) => {
    pending = blob;
    return 'blob:test';
  };
  URL.revokeObjectURL = () => undefined;
  // The page saves a file by clicking a link with a `download` name.
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({ name: this.download, blob: pending! });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const button = async (name: string) =>
  screen.findByRole('button', { name: `Download CSV: ${name}` });

describe('/owner Download CSV', () => {
  it('has one button on each of the four tables, each on its own tab', async () => {
    for (const [tab, name] of [
      ['money', 'month by month'],
      ['deals', 'every deal'],
      ['creators', 'every creator'],
      ['brands', 'every brand'],
    ] as const) {
      mock();
      const view = renderWithProviders(<OwnerPage tab={tab} />);
      expect(await button(name)).toBeInTheDocument();
      view.unmount();
    }
  });

  it('downloads the deals for the range and filters on screen, under the shared file name', async () => {
    setSearch('range=custom&from=2026-10-01&to=2026-10-05&status=COMPLETED&q=kurta&hidden=true');
    const api = mock();
    renderWithProviders(<OwnerPage tab="deals" />);
    fireEvent.click(await button('every deal'));
    await waitFor(() => expect(saved).toHaveLength(1));
    const url = lastUrl(api.fetchMock, '/owner/export/deals');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: '2026-10-01',
      to: '2026-10-05',
      status: 'COMPLETED',
      q: 'kurta',
      showHidden: 'true',
    });
    expect(saved[0]!.name).toBe('valueskins-deals-2026-10-01-2026-10-05.csv');
    expect(await saved[0]!.blob.text()).toContain('A,B');
  });

  it('names an all-time file all-time and sends no filter that is not set', async () => {
    const api = mock();
    renderWithProviders(<OwnerPage tab="deals" />);
    fireEvent.click(await button('every deal'));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(lastUrl(api.fetchMock, '/owner/export/deals').search).toBe('');
    expect(saved[0]!.name).toBe('valueskins-deals-all-time.csv');
  });

  it('downloads the months for the range and the deal type on the Money tab', async () => {
    setSearch('range=last-month&kind=PAID');
    const api = mock();
    renderWithProviders(<OwnerPage tab="money" />);
    fireEvent.click(await button('month by month'));
    await waitFor(() => expect(saved).toHaveLength(1));
    const url = lastUrl(api.fetchMock, '/owner/export/months');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
      kind: 'PAID',
    });
    expect(saved[0]!.name).toBe('valueskins-months-2026-09-01-2026-09-30.csv');
  });

  it('downloads the deals of the deal type in the top bar', async () => {
    setSearch('kind=BARTER_PRODUCTS');
    const api = mock();
    renderWithProviders(<OwnerPage tab="deals" />);
    fireEvent.click(await button('every deal'));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(lastUrl(api.fetchMock, '/owner/export/deals').searchParams.get('kind')).toBe(
      'BARTER_PRODUCTS',
    );
  });

  it('has no month by month download on Overview, which no longer shows the months', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="overview" />);
    await screen.findByText('Completion rate', { selector: '.owner-headline-label' });
    expect(screen.queryByRole('button', { name: /Download CSV/ })).not.toBeInTheDocument();
  });

  it('downloads the creators and brands with their own filters', async () => {
    setSearch('range=custom&from=2026-09-01&to=2026-09-30&cq=anu&city=Pune&onboarded=true&bq=acme');
    const api = mock();
    const view = renderWithProviders(<OwnerPage tab="creators" />);
    fireEvent.click(await button('every creator'));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(
      Object.fromEntries(lastUrl(api.fetchMock, '/owner/export/creators').searchParams),
    ).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
      q: 'anu',
      city: 'Pune',
      onboarded: 'true',
    });
    expect(saved[0]!.name).toBe('valueskins-creators-2026-09-01-2026-09-30.csv');

    view.unmount();
    renderWithProviders(<OwnerPage tab="brands" />);
    fireEvent.click(await button('every brand'));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(Object.fromEntries(lastUrl(api.fetchMock, '/owner/export/brands').searchParams)).toEqual(
      {
        from: '2026-09-01',
        to: '2026-09-30',
        q: 'acme',
      },
    );
    expect(saved[1]!.name).toBe('valueskins-brands-2026-09-01-2026-09-30.csv');
  });

  it('says so, in plain words next to the button, when the file could not be made', async () => {
    mock({
      'GET /owner/export/deals': apiError(
        413,
        'EXPORT_TOO_LARGE',
        'This file would have more than 20,000 rows. Choose a shorter date range or add a filter.',
      ),
    });
    renderWithProviders(<OwnerPage tab="deals" />);
    fireEvent.click(await button('every deal'));
    const section = screen.getByRole('region', { name: 'Every deal' });
    const alert = await within(section).findByRole('alert');
    expect(alert).toHaveTextContent('Choose a shorter date range');
    expect(saved).toHaveLength(0);
    // The button works again.
    expect(await button('every deal')).toBeEnabled();
  });

  it('sends the owner to the login page when the session has run out', async () => {
    const api = mock({
      'GET /owner/export/creators': apiError(401, 'UNAUTHENTICATED', 'Log in again'),
    });
    renderWithProviders(<OwnerPage tab="creators" />);
    fireEvent.click(await button('every creator'));
    await waitFor(() => expect(api.called('GET /owner/export/creators')).toHaveLength(1));
    expect(saved).toHaveLength(0);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Download CSV: every creator' })).toBeNull(),
    );
  });
});
