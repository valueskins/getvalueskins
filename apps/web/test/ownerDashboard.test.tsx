import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apiError, mockApi } from './helpers/api';
import { nav, setSearch } from './helpers/nav';
import { OwnerPage, type OwnerTabName } from './helpers/ownerPage';
import { renderWithProviders } from './helpers/render';
import type { OwnerAttentionItem } from '@valueskins/shared';
import { healthProblemCount } from '@/components/owner/OwnerFrame';
import {
  ownerComparisonText,
  ownerPreviousRange,
  ownerTabHref,
  readOwnerRange,
} from '@/components/owner/ownerRange';

const TABS: Array<[OwnerTabName, string]> = [
  ['overview', 'Overview'],
  ['money', 'Money'],
  ['deals', 'Deals'],
  ['creators', 'Creators'],
  ['brands', 'Brands'],
  ['health', 'Health'],
];

const NOW = new Date('2026-12-06T04:30:00Z');
const choice = (query: string) => readOwnerRange(new URLSearchParams(query), NOW);

describe('the six owner tabs (SPEC 12a)', () => {
  it.each(TABS)(
    '%s renders behind the owner session, with its title and the range picker',
    async (tab, title) => {
      mockApi({ 'GET /owner/me': { ok: true } });
      renderWithProviders(<OwnerPage tab={tab} />);
      expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Date range' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: title, current: 'page' })).toBeInTheDocument();
    },
  );

  it.each(TABS)(
    '%s goes to the login page without a session and shows nothing',
    async (tab, title) => {
      mockApi({ 'GET /owner/me': apiError(401, 'UNAUTHENTICATED', 'Owner login required') });
      renderWithProviders(<OwnerPage tab={tab} />);
      await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/owner/login'));
      expect(screen.queryByRole('heading', { level: 1, name: title })).toBeNull();
    },
  );

  it('keeps the range in every tab link, and drops the list filters', async () => {
    setSearch('range=custom&from=2026-11-01&to=2026-11-30&status=COMPLETED&cq=anu');
    mockApi({ 'GET /owner/me': { ok: true } });
    renderWithProviders(<OwnerPage tab="overview" />);
    const side = await screen.findByRole('navigation', { name: 'Owner' });
    const query = '?range=custom&from=2026-11-01&to=2026-11-30';
    expect(within(side).getByRole('link', { name: 'Money' })).toHaveAttribute(
      'href',
      `/owner/money${query}`,
    );
    expect(within(side).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      `/owner${query}`,
    );
    expect(ownerTabHref('/owner/deals', new URLSearchParams())).toBe('/owner/deals');
  });

  it('puts a chosen range in the URL of the tab being shown', async () => {
    mockApi({ 'GET /owner/me': { ok: true } });
    renderWithProviders(<OwnerPage tab="money" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Last month' }));
    expect(nav.replace).toHaveBeenCalledWith('/owner/money?range=last-month');
  });

  it('shows the comparison text in the top bar', async () => {
    setSearch('range=last-month');
    mockApi({ 'GET /owner/me': { ok: true } });
    renderWithProviders(<OwnerPage tab="deals" />);
    expect(await screen.findByText(/compared with/)).toBeInTheDocument();
  });
});

describe('the Health dot', () => {
  const item = (type: OwnerAttentionItem['type'], count: number): OwnerAttentionItem => ({
    type,
    group: null,
    count,
    amountPaise: null,
    dealIds: [],
  });

  it('counts every problem from the attention list, and never what creators are owed', async () => {
    const api = mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/attention': {
        kind: 'ALL',
        items: [
          item('OWED_TO_CREATORS', 9),
          item('OPEN_DISPUTES', 1),
          item('FAILED_EMAILS', 2),
          item('SHIPPING_OVERDUE', 1),
        ],
      },
    });
    renderWithProviders(<OwnerPage tab="money" />);
    const side = await screen.findByRole('navigation', { name: 'Owner' });
    const dot = await within(side).findByLabelText('4 to look at');
    expect(dot).toHaveTextContent('4');
    expect(dot.closest('a')).toHaveTextContent('Health');
    // The dot no longer asks for the Health tab's numbers.
    const paths = api.fetchMock.mock.calls.map(
      ([i]) => new URL(String(i), 'http://localhost').pathname,
    );
    expect(paths).not.toContain('/api/owner/health');
  });

  it('draws nothing when the only item is money owed to creators', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/attention': { kind: 'ALL', items: [item('OWED_TO_CREATORS', 9)] },
    });
    renderWithProviders(<OwnerPage tab="money" />);
    const side = await screen.findByRole('navigation', { name: 'Owner' });
    await waitFor(() => expect(side).toBeInTheDocument());
    expect(within(side).queryByRole('img')).toBeNull();
  });

  it('works the count out from the items', () => {
    expect(healthProblemCount(undefined)).toBe(0);
    expect(
      healthProblemCount({
        kind: 'ALL',
        items: [item('OWED_TO_CREATORS', 5), item('WEBHOOK_PROBLEMS', 2), item('NOT_RECEIVED', 1)],
      }),
    ).toBe(3);
  });
});

describe('the menu under 1024 pixels', () => {
  it('has one tab list, which the menu button opens and closes', async () => {
    mockApi({ 'GET /owner/me': { ok: true } });
    renderWithProviders(<OwnerPage tab="overview" />);
    const button = await screen.findByRole('button', { name: 'Menu' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('navigation', { name: 'Owner' })).toHaveLength(1);
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelector('.owner-side')).toHaveAttribute('data-open', 'true');
  });
});

describe('the dashboard styles', () => {
  const css = readFileSync(join(__dirname, '..', 'app', 'owner', 'owner.css'), 'utf8');
  const block = (selector: string, from = 0) => {
    const at = css.indexOf(selector, from);
    return css.slice(at, css.indexOf('}', at));
  };
  it('is a 232 pixel fixed sidebar from 1024 pixels, and a top bar below', () => {
    const wide = css.slice(css.indexOf('@media (min-width: 1024px)'));
    expect(block('.owner-side {', css.indexOf('@media (min-width: 1024px)'))).toContain(
      'width: 232px',
    );
    expect(block('.owner-side {', css.indexOf('@media (min-width: 1024px)'))).toContain(
      'position: fixed',
    );
    expect(wide).toContain('.owner-menu-button');
    expect(block('.owner-side {')).toContain('position: sticky');
  });
  it('keeps the content to 1200 pixels and the title in the body font at 28 pixels, weight 600', () => {
    expect(block('.owner-content {')).toContain('max-width: 1200px');
    const title = block('.owner-topbar-title {');
    expect(title).toContain('font-size: 28px');
    expect(title).toContain('font-weight: 600');
    expect(title).toContain('var(--font-sans)');
  });
  it('names no lime colour', () => {
    expect(css).not.toMatch(/lime/);
  });
});

describe('the comparison period', () => {
  it('compares this month with the same days of the month before', () => {
    expect(ownerComparisonText(choice('range=this-month'))).toBe(
      '1 to 6 Dec 2026 compared with 1 to 6 Nov 2026',
    );
  });
  it('compares last month with the whole month before it, across a year end', () => {
    expect(ownerPreviousRange(choice('range=last-month'))).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    });
    const january = readOwnerRange(
      new URLSearchParams('range=this-month'),
      new Date('2026-01-31T04:30:00Z'),
    );
    expect(ownerPreviousRange(january)).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });
  it('shortens the same days when the month before is shorter', () => {
    const march = readOwnerRange(
      new URLSearchParams('range=this-month'),
      new Date('2026-03-31T04:30:00Z'),
    );
    expect(ownerPreviousRange(march)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
  it('compares last 90 days and custom ranges with the equal-length period before', () => {
    expect(ownerPreviousRange(choice('range=custom&from=2026-11-10&to=2026-11-19'))).toEqual({
      from: '2026-10-31',
      to: '2026-11-09',
    });
    expect(ownerPreviousRange(choice('range=last-90-days'))).toEqual({
      from: '2026-06-10',
      to: '2026-09-07',
    });
  });
  it('has no comparison for all time', () => {
    expect(ownerPreviousRange(choice(''))).toBeNull();
    expect(ownerComparisonText(choice(''))).toBe('All time');
  });
  it('writes a single day and a range over a year end in full', () => {
    expect(ownerComparisonText(choice('range=custom&from=2026-12-06&to=2026-12-06'))).toBe(
      '6 Dec 2026 compared with 5 Dec 2026',
    );
    expect(ownerComparisonText(choice('range=custom&from=2025-12-30&to=2026-01-02'))).toBe(
      '30 Dec 2025 to 2 Jan 2026 compared with 26 to 29 Dec 2025',
    );
  });
});
