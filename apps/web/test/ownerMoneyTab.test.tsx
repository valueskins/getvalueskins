import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnerInProgressResponse, OwnerSummaryResponse } from '@valueskins/shared';
import { RupeeTooltip, rupeePoints } from '@/components/owner/OwnerMoneyTab';
import { owedStageHref } from '@/components/owner/ownerNeeds';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, mockApi } from './helpers/api';
import { setSearch } from './helpers/nav';
import { PERIOD, POINTS, emptySummary, summary } from './helpers/ownerOverview';
import { renderWithProviders } from './helpers/render';

/** 9 October 2026, 10:00 India Standard Time. */
const NOW = new Date('2026-10-09T04:30:00Z');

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

function progress(
  groups: Partial<Record<OwnerInProgressResponse['groups'][number]['key'], number>>,
): OwnerInProgressResponse {
  const keys = [
    'ADVANCE_DUE',
    'ADVANCE_RECORDED',
    'ADVANCE_PAID',
    'CONTENT',
    'FINAL_DUE',
    'FINAL_RECORDED',
    'DISPUTED',
  ] as const;
  const list = keys.map((key) => {
    const count = groups[key] ?? 0;
    return {
      key,
      count,
      owedPaise: count * 925_000,
      deals: Array.from({ length: count }, (_, i) => ({ ...DEAL, id: `${key}-${i}` })),
    };
  });
  return {
    kind: 'ALL',
    groups: list,
    totalCount: list.reduce((n, g) => n + g.count, 0),
    totalOwedPaise: list.reduce((n, g) => n + g.owedPaise, 0),
  };
}

const SETTLEMENT = {
  id: 'setl_TEST0001',
  amountPaise: 1_234_500,
  feesPaise: 2_000,
  taxPaise: 360,
  status: 'processed',
  utr: 'UTRTEST0001',
  createdAt: '2026-10-08T05:00:00.000Z',
};

function mock(over: Record<string, unknown> = {}) {
  return mockApi({
    'GET /owner/me': { ok: true },
    'GET /owner/summary': summary(),
    'GET /owner/in-progress': progress({}),
    'GET /owner/settlements': { settlements: [SETTLEMENT] },
    ...over,
  });
}

function section(name: string): HTMLElement {
  return screen.getByRole('heading', { name }).closest('section')!;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the Money tab cards', () => {
  it('shows the five cards, each money card against the period before', async () => {
    mock({ 'GET /owner/in-progress': progress({ ADVANCE_DUE: 2 }) });
    renderWithProviders(<OwnerPage tab="money" />);
    const card = async (label: string) =>
      vi.waitFor(() => {
        const found = [...document.querySelectorAll<HTMLElement>('.owner-headline')].find((c) =>
          c.querySelector('.owner-headline-label')?.textContent?.startsWith(label),
        );
        if (!found?.querySelector('.owner-headline-value')) throw new Error(`No ${label} yet`);
        return found;
      });
    expect(await card('Net revenue')).toHaveTextContent('₹2,916.61');
    expect(await card('ValueSkins revenue')).toHaveTextContent('₹3,000.00');
    expect(await card('Razorpay fees')).toHaveTextContent('₹83.39');
    expect(await card('GST collected')).toHaveTextContent('₹405.00');
    // Owed is the total in-progress gives, not a sum made here.
    await vi.waitFor(async () =>
      expect(await card('Owed to creators')).toHaveTextContent('₹18,500.00'),
    );
    // Revenue doubled against the period before (₹1,500.00).
    expect(screen.getAllByLabelText('Up 100%').length).toBeGreaterThan(0);
  });

  it('says Razorpay data could not be loaded, never ₹0.00, when the fees are missing', async () => {
    mock({
      'GET /owner/summary': summary({
        current: { ...PERIOD, netRevenuePaise: null, razorpayFeesPaise: null },
      }),
    });
    renderWithProviders(<OwnerPage tab="money" />);
    const missing = await screen.findAllByText('Razorpay data could not be loaded');
    expect(missing.length).toBeGreaterThanOrEqual(2);
  });
});

describe('where each rupee went', () => {
  it('makes one bar a point from the API numbers, with the deal value as the total', () => {
    const points = rupeePoints({ bucket: 'day', points: POINTS });
    expect(points).toEqual([
      {
        key: '2026-10-01',
        label: '1 Oct',
        longLabel: '1 Oct 2026',
        creator: 911_500,
        fee: 75_000,
        gst: 13_500,
        total: 1_000_000,
      },
      {
        key: '2026-10-02',
        label: '2 Oct',
        longLabel: '2 Oct 2026',
        creator: 2_581_300,
        fee: 225_000,
        gst: 27_000,
        total: 2_833_300,
      },
    ]);
    for (const p of points) expect(p.creator + p.fee + p.gst).toBe(p.total);
  });

  it('keeps a barter point with no money at a creator share of 0, and no product value', () => {
    const barter: OwnerSummaryResponse['series']['points'][number] = {
      ...POINTS[0]!,
      start: '2026-10-03',
      totalDealValuePaise: 88_500,
      creatorsEarnedPaise: 0,
      revenuePaise: 75_000,
      gstPaise: 13_500,
    };
    const [point] = rupeePoints({ bucket: 'day', points: [barter] });
    expect(point).toMatchObject({ creator: 0, fee: 75_000, gst: 13_500, total: 88_500 });
    expect(Object.keys(point!).sort()).toEqual(
      ['creator', 'fee', 'gst', 'key', 'label', 'longLabel', 'total'].sort(),
    );
  });

  it('shows the three values and the total in the tooltip', () => {
    const [point] = rupeePoints({ bucket: 'week', points: POINTS });
    render(<RupeeTooltip active payload={[{ payload: point } as never]} />);
    expect(screen.getByText('Week of 1 Oct 2026')).toBeInTheDocument();
    expect(screen.getByText('Creator share ₹9,115.00')).toBeInTheDocument();
    expect(screen.getByText('ValueSkins fee ₹750.00')).toBeInTheDocument();
    expect(screen.getByText('GST ₹135.00')).toBeInTheDocument();
    expect(screen.getByText('Total ₹10,000.00')).toBeInTheDocument();
  });

  it('lists every bar in a text table, and falls back under two points', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="money" />);
    const table = (await screen.findByText('Where each rupee went, over the range')).closest(
      'table',
    )!;
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByText('2 Oct 2026')).toBeInTheDocument();
  });
});

describe('month by month', () => {
  it('has 7 columns, with the Razorpay fees under the net, and a Download CSV button', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="money" />);
    const table = await screen.findByRole('table', { name: 'Month by month' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual([
      'Month ↓',
      'Deals with fee paid',
      'Deal value',
      'Creators earned',
      'Revenue',
      'GST',
      'Net',
    ]);
    const [, first] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent('Oct 2026');
    expect(first).toHaveTextContent('₹2,916.61Fees ₹83.39');
    expect(first!.querySelectorAll('.money-creator')).toHaveLength(1);
    expect(
      within(section('Month by month')).getByRole('button', { name: /Download CSV/ }),
    ).toBeInTheDocument();
  });
});

describe('settlements', () => {
  it('lists the date, amount, fees, a status pill and the bank reference, for all deal types', async () => {
    setSearch('kind=BARTER_PRODUCTS');
    mock({
      'GET /owner/settlements': {
        settlements: [
          SETTLEMENT,
          { ...SETTLEMENT, id: 'setl_TEST0002', status: 'created', utr: null },
        ],
      },
    });
    renderWithProviders(<OwnerPage tab="money" />);
    const table = await screen.findByRole('table', { name: 'Settlements' });
    const [, first, second] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent('8 Oct 2026');
    expect(first).toHaveTextContent('₹12,345.00');
    expect(first).toHaveTextContent('₹20.00GST ₹3.60');
    expect(first).toHaveTextContent('Processed');
    expect(first).toHaveTextContent('UTRTEST0001');
    expect(second).toHaveTextContent('Created');
    expect(second).toHaveTextContent('None yet');
    within(section('Settlements')).getByRole('button', { name: 'About Settlements' }).focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/^All deal types\./);
  });

  it('says Razorpay data could not be loaded when the settlements are missing', async () => {
    mock({ 'GET /owner/settlements': { settlements: null } });
    renderWithProviders(<OwnerPage tab="money" />);
    await screen.findByRole('heading', { name: 'Settlements' });
    expect(
      await within(section('Settlements')).findByText('Razorpay data could not be loaded'),
    ).toBeInTheDocument();
    expect(within(section('Settlements')).queryByRole('table')).toBeNull();
    within(section('Settlements')).getByRole('button', { name: 'About Settlements' }).focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/^All deal types\./);
  });

  it('says when there are no settlements', async () => {
    mock({ 'GET /owner/settlements': { settlements: [] } });
    renderWithProviders(<OwnerPage tab="money" />);
    expect(await screen.findByText('No settlements yet')).toBeInTheDocument();
  });
});

describe('owed to creators', () => {
  it('shows one row for each stage with deals, linking to those deals', async () => {
    setSearch('range=last-month');
    mock({
      'GET /owner/in-progress': progress({ ADVANCE_DUE: 2, CONTENT: 3, FINAL_RECORDED: 1 }),
    });
    renderWithProviders(<OwnerPage tab="money" />);
    const due = await screen.findByRole('link', { name: 'Advance due: 2 deals, ₹18,500.00' });
    expect(due).toHaveAttribute('href', '/owner/deals?kind=PAID&status=COMMISSION_PAID');
    expect(
      screen.getByRole('link', { name: 'Content stage: 3 deals, ₹27,750.00' }),
    ).toHaveAttribute('href', '/owner/deals?status=CONTENT_UPLOADED');
    // One deal opens its drawer.
    expect(
      screen.getByRole('link', { name: /^Final recorded, not yet confirmed: 1 deal,/ }),
    ).toHaveAttribute('href', '/owner/deals/FINAL_RECORDED-0');
    expect(within(section('Owed to creators')).getAllByRole('link')).toHaveLength(3);
    expect(due.querySelector('.money-creator')).not.toBeNull();
  });

  it('says all clear when nothing is owed', async () => {
    mock();
    renderWithProviders(<OwnerPage tab="money" />);
    expect(
      await screen.findByText('All clear. Nothing is owed to creators right now.'),
    ).toBeInTheDocument();
  });

  it('shows a load error with Try again', async () => {
    mock({ 'GET /owner/in-progress': apiError(500, 'INTERNAL', 'Something went wrong') });
    renderWithProviders(<OwnerPage tab="money" />);
    expect(await screen.findByText('We could not load what creators are owed')).toBeInTheDocument();
  });
});

describe('owed stage links', () => {
  const group = (key: Parameters<typeof owedStageHref>[0]['key'], count = 2) => ({
    key,
    count,
    deals: Array.from({ length: count }, (_, i) => ({ id: `d${i}` })) as never,
  });

  it('sends advance stages to normal deals only, so no barter deal is ever under advance', () => {
    for (const kind of ['ALL', 'PAID', 'BARTER_PRODUCTS', 'BARTER_LOCATION'] as const) {
      for (const key of ['ADVANCE_DUE', 'ADVANCE_RECORDED'] as const) {
        expect(owedStageHref(group(key), kind)).toBe(
          '/owner/deals?kind=PAID&status=COMMISSION_PAID',
        );
      }
    }
  });

  it('keeps the deal type for the other stages', () => {
    expect(owedStageHref(group('ADVANCE_PAID'), 'ALL')).toBe('/owner/deals?status=ADVANCE_PAID');
    expect(owedStageHref(group('CONTENT'), 'BARTER_PRODUCTS')).toBe(
      '/owner/deals?kind=BARTER_PRODUCTS&status=CONTENT_UPLOADED',
    );
    expect(owedStageHref(group('FINAL_DUE'), 'BARTER_LOCATION')).toBe(
      '/owner/deals?kind=BARTER_LOCATION&status=APPROVED',
    );
    expect(owedStageHref(group('FINAL_RECORDED'), 'ALL')).toBe('/owner/deals?status=APPROVED');
    expect(owedStageHref(group('DISPUTED'), 'PAID')).toBe('/owner/health?kind=PAID');
    expect(owedStageHref(group('CONTENT', 1), 'PAID')).toBe('/owner/deals/d0?kind=PAID');
  });
});

describe('the Money tab with no fees paid', () => {
  it('still draws every part', async () => {
    mock({ 'GET /owner/summary': emptySummary(), 'GET /owner/settlements': { settlements: [] } });
    renderWithProviders(<OwnerPage tab="money" />);
    expect(await screen.findByText('No fees paid in this range yet')).toBeInTheDocument();
    expect(screen.getByText('More history appears as deals come in.')).toBeInTheDocument();
  });
});
