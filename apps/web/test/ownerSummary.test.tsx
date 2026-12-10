import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnerPage } from './helpers/ownerPage';
import { mockApi } from './helpers/api';
import { nav, setSearch } from './helpers/nav';
import { overviewRoutes } from './helpers/ownerOverview';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');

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
