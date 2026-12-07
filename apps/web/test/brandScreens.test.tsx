import { act as rtlAct, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DealMineItem } from '@valueskins/shared';
import {
  BARTER_LOCATION_DESCRIPTION_TEMPLATE,
  BARTER_PRODUCTS_DESCRIPTION_TEMPLATE,
  DEAL_DESCRIPTION_TEMPLATE,
  GUIDE_NOT_TICKED_MESSAGE,
  GUIDE_TICK_LABEL,
  type DealKind,
} from '@valueskins/shared';
import { CampaignsPage } from '@/components/brand/CampaignsPage';
import { DealForm } from '@/components/brand/DealForm';
import { NewDealPage } from '@/components/brand/NewDealPage';
import { AUTOSAVE_MS } from '@/lib/draftStore';
import { apiError, json, mockApi } from './helpers/api';
import { act, BRAND, CREATOR, DEAL_ID, makeDeal } from './helpers/deals';
import { CONFIG } from './helpers/fixtures';
import { nav, setSearch } from './helpers/nav';
import { meAs } from './helpers/dealPage';
import { renderWithProviders } from './helpers/render';

afterEach(() => {
  vi.useRealTimers();
  try {
    window.localStorage.clear();
  } catch {
    // jsdom has it.
  }
});

function item(status: DealMineItem['status'], over: Partial<DealMineItem> = {}): DealMineItem {
  const d = makeDeal(status);
  return {
    id: `${status}-id`,
    shortId: d.shortId,
    status,
    title: `${status} deal`,
    description: d.description,
    budgetPaise: d.budgetPaise,
    creatorAmountPaise: d.creatorAmountPaise,
    advancePaise: d.advancePaise,
    finalPaise: d.finalPaise,
    applicationDeadline: '2099-01-10',
    contentUploadDeadline: '2099-01-20',
    dealDeadline: '2099-01-25',
    publishedAt: d.publishedAt,
    createdAt: d.createdAt,
    brand: BRAND,
    yourTurn: false,
    nextStep: null,
    applicantCount: null,
    applicationsOpen: null,
    creator: null,
    receivedPaise: null,
    completedAt: null,
    cancelledAt: null,
    cancelledByRole: null,
    cancellationReason: null,
    ...over,
  };
}

describe('campaigns', () => {
  it('groups deals, filters them, and says what a draft still needs', async () => {
    mockApi({
      'GET /deals/mine': {
        items: [
          item('DRAFT', { title: 'My draft', budgetPaise: null }),
          item('OPEN', { applicantCount: 3, applicationsOpen: true }),
          item('COMMISSION_PAID', { yourTurn: true, nextStep: 'PAY_ADVANCE', creator: CREATOR }),
          item('COMPLETED', { completedAt: '2026-10-11T00:00:00Z', creator: CREATOR }),
          item('CANCELLED', { cancellationReason: 'Launch moved' }),
        ],
        nextCursor: null,
      },
    });
    renderWithProviders(<CampaignsPage />);
    expect(await screen.findByRole('heading', { name: /Drafts/ })).toBeInTheDocument();
    expect(screen.getByText('Add a budget')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute(
      'href',
      '/campaigns/DRAFT-id/edit',
    );
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('1 need you')).toBeInTheDocument();
    expect(screen.getByText('Pay the 30% advance by UPI')).toBeInTheDocument();
    expect(screen.getByText('Launch moved')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Open/ }));
    expect(screen.queryByRole('heading', { name: /Drafts/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Open/ })).toBeInTheDocument();
  });

  it('marks a barter draft and checks it with its own rules', async () => {
    mockApi({
      'GET /deals/mine': {
        items: [
          item('DRAFT', {
            title: 'My barter draft',
            description: 'Visit our test cafe',
            kind: 'BARTER_LOCATION',
            budgetPaise: null,
            creatorAmountPaise: 0,
          }),
        ],
        nextCursor: null,
      },
    });
    renderWithProviders(<CampaignsPage />);
    expect(await screen.findByText('Barter: At a location')).toBeInTheDocument();
    expect(screen.getByText('No money, barter')).toBeInTheDocument();
    expect(screen.queryByText('Add a budget')).not.toBeInTheDocument();
    expect(screen.queryByText('No budget yet')).not.toBeInTheDocument();
  });

  it('deletes a draft after a confirm', async () => {
    const api = mockApi({
      'GET /deals/mine': { items: [item('DRAFT', { title: 'My draft' })], nextCursor: null },
      'DELETE /deals/DRAFT-id': json(200, { ok: true }),
    });
    renderWithProviders(<CampaignsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete My draft' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete draft' }),
    );
    await waitFor(() => expect(api.called('DELETE /deals/DRAFT-id')).toHaveLength(1));
  });

  it('shows the empty state', async () => {
    mockApi({ 'GET /deals/mine': { items: [], nextCursor: null } });
    renderWithProviders(<CampaignsPage />);
    expect(
      await screen.findByRole('heading', { name: 'You have not posted a deal yet' }),
    ).toBeInTheDocument();
  });
});

function renderForm(
  routes: Record<string, unknown> = {},
  draft = null as ReturnType<typeof makeDeal> | null,
  kind?: DealKind,
) {
  const api = mockApi({ 'GET /me': meAs('brand'), 'GET /config': CONFIG, ...routes });
  const view = renderWithProviders(<DealForm draft={draft} kind={kind} />);
  return { api, ...view };
}

const tick = () => fireEvent.click(screen.getByRole('checkbox', { name: GUIDE_TICK_LABEL }));

/** Puts dates the shared check accepts (all in the future, in order) straight into the form via its calendar. */
function pickDate(id: string, steps: number) {
  fireEvent.click(document.getElementById(id)!);
  const dialog = screen.getByRole('dialog', { name: /Pick the/ });
  for (let i = 0; i < steps; i += 1) fireEvent.keyDown(dialog, { key: 'ArrowDown' });
  fireEvent.click(document.activeElement as HTMLElement);
}

async function fillValid() {
  fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Test kurta reel' } });
  fireEvent.click(screen.getByRole('button', { name: 'Insert template' }));
  fireEvent.change(screen.getByLabelText('Budget in rupees'), { target: { value: '10000' } });
  pickDate('f-applicationDeadline', 1);
  pickDate('f-contentUploadDeadline', 2);
  pickDate('f-dealDeadline', 3);
  tick();
}

describe('post a deal', () => {
  it('adds commas to the budget and shows the breakdown only from the minimum', async () => {
    renderForm();
    const budget = await screen.findByLabelText('Budget in rupees');
    fireEvent.change(budget, { target: { value: '1999' } });
    expect(budget).toHaveValue('1,999');
    expect(
      screen.getByText('Enter ₹2,000.00 or more to see what the creator gets and when.'),
    ).toBeInTheDocument();
    fireEvent.change(budget, { target: { value: '1000000' } });
    expect(budget).toHaveValue('10,00,000');
    const breakdown = screen.getByLabelText('Payment breakdown');
    expect(breakdown).toHaveTextContent('₹885.00');
    expect(breakdown).toHaveTextContent('Creators see: You receive ₹9,99,115.00');
    // Only the creator's amounts are lime: the 30%, the 70% and what the creator receives.
    expect([...breakdown.querySelectorAll('.money-creator')]).toHaveLength(3);
    expect(breakdown.querySelectorAll('.money-creator-soft')).toHaveLength(1);
  });

  it('shows the whole breakdown at the ₹2,000 minimum: ₹885.00 fee, ₹334.50 then ₹780.50 to the creator', async () => {
    renderForm();
    fireEvent.change(await screen.findByLabelText('Budget in rupees'), {
      target: { value: '2000' },
    });
    const breakdown = screen.getByLabelText('Payment breakdown');
    expect(breakdown).toHaveTextContent('₹885.00');
    expect(breakdown).toHaveTextContent('₹334.50');
    expect(breakdown).toHaveTextContent('₹780.50');
    expect(breakdown).toHaveTextContent('₹2,000.00');
  });

  it('takes the minimum from /api/config, not from a number in the page', async () => {
    renderForm({ 'GET /config': { ...CONFIG, minBudgetPaise: 3_200_00 } });
    const budget = await screen.findByLabelText('Budget in rupees');
    expect(await screen.findByText('Whole rupees. The minimum is ₹3,200.00.')).toBeInTheDocument();
    fireEvent.change(budget, { target: { value: '3000' } });
    expect(
      screen.getByText('Enter ₹3,200.00 or more to see what the creator gets and when.'),
    ).toBeInTheDocument();
    fireEvent.change(budget, { target: { value: '3200' } });
    expect(screen.getByLabelText('Payment breakdown')).toHaveTextContent('₹3,200.00');
  });

  it('inserts the deal template', async () => {
    renderForm();
    fireEvent.click(await screen.findByRole('button', { name: 'Insert template' }));
    expect(screen.getByLabelText('Description')).toHaveValue(DEAL_DESCRIPTION_TEMPLATE);
  });

  it('checks the fields with the shared rules before publishing, with a summary of every problem', async () => {
    const { api } = renderForm();
    fireEvent.change(await screen.findByLabelText('Budget in rupees'), {
      target: { value: '100' },
    });
    tick();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    const summary = screen.getByRole('alert');
    expect(within(summary).getByRole('link', { name: 'Add a title' })).toHaveAttribute(
      'href',
      '#f-title',
    );
    expect(
      within(summary).getByRole('link', { name: 'The budget must be at least ₹2,000.00' }),
    ).toHaveAttribute('href', '#f-budget');
    expect(
      within(summary).getByRole('link', { name: 'Add a date for "Apply by"' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.calls.filter((c) => c.key.startsWith('POST'))).toHaveLength(0);
  });

  it('saves the draft, publishes from the confirm, and opens the deal', async () => {
    const created = makeDeal('DRAFT');
    const { api } = renderForm({
      'POST /deals': json(201, { deal: created }),
      [`POST /deals/${DEAL_ID}/publish`]: json(200, { deal: makeDeal('OPEN') }),
    });
    await fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    const dialog = screen.getByRole('dialog', { name: 'Publish Test kurta reel?' });
    expect(dialog).toHaveTextContent('You cannot edit a deal once it is published.');
    expect(dialog).toHaveTextContent('₹10,000.00');
    // In the confirm only the creator's amount is lime, not the budget or the fee.
    expect([...dialog.querySelectorAll('.money-creator')]).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(`/deals/${DEAL_ID}`));
    expect(api.called('POST /deals')[0]!.body).toMatchObject({
      title: 'Test kurta reel',
      budgetRupees: 10000,
      description: DEAL_DESCRIPTION_TEMPLATE,
    });
    expect(api.called(`POST /deals/${DEAL_ID}/publish`)).toHaveLength(1);
    expect(api.called(`POST /deals/${DEAL_ID}/publish`)[0]!.body).toEqual({ guideAccepted: true });
  });

  it('puts the server’s publish problems under the fields, and words the daily limit', async () => {
    const created = makeDeal('DRAFT');
    renderForm({
      'POST /deals': json(201, { deal: created }),
      [`POST /deals/${DEAL_ID}/publish`]: apiError(
        429,
        'PUBLISH_LIMIT',
        'You can publish up to 10 deals a day',
      ),
    });
    await fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('You can publish up to 10 deals a day')).toBeInTheDocument();
  });

  it('keeps a copy on this device on blur and every 30 seconds, and offers it back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const first = renderForm();
    const title = await screen.findByLabelText('Title');
    fireEvent.change(title, { target: { value: 'Draft on device' } });
    fireEvent.blur(title);
    expect(JSON.parse(window.localStorage.getItem('vs:deal-draft:new')!).fields.title).toBe(
      'Draft on device',
    );
    expect(
      screen.getByText(/Saved on this device at/, { selector: '[role="status"]' }),
    ).toBeInTheDocument();

    fireEvent.change(title, { target: { value: 'Draft on device, edited' } });
    rtlAct(() => vi.advanceTimersByTime(AUTOSAVE_MS + 10));
    expect(JSON.parse(window.localStorage.getItem('vs:deal-draft:new')!).fields.title).toBe(
      'Draft on device, edited',
    );
    first.unmount();

    renderForm();
    fireEvent.click(await screen.findByRole('button', { name: 'Restore them' }));
    expect(screen.getByLabelText('Title')).toHaveValue('Draft on device, edited');
  });

  it('says where to add billing details when publishing needs them', async () => {
    const draft = makeDeal('DRAFT');
    renderForm(
      {
        [`PATCH /deals/${DEAL_ID}`]: json(200, { deal: draft }),
        [`POST /deals/${DEAL_ID}/publish`]: apiError(
          409,
          'BILLING_REQUIRED',
          'Add billing details to publish',
        ),
      },
      draft,
    );
    await fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByRole('link', { name: 'Add billing details' })).toHaveAttribute(
      'href',
      '/settings#billing',
    );
  });
});

describe('the Guide for brands', () => {
  it('is open in the form, with the support address, and Publish waits for the tick', async () => {
    renderForm();
    expect(await screen.findByRole('link', { name: CONFIG.supportEmail })).toBeInTheDocument();
    expect(screen.getByText(/A\. The amount you post is final\./)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('{supportEmail}');
    const publish = screen.getByRole('button', { name: 'Publish' });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription(GUIDE_NOT_TICKED_MESSAGE);
    tick();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
  });
});

describe('choosing the kind of deal', () => {
  const open = (barterOpen: boolean) => {
    mockApi({ 'GET /me': meAs('brand'), 'GET /config': { ...CONFIG, barterOpen } });
    return renderWithProviders(<NewDealPage />);
  };

  it('asks normal or barter first, then where the barter happens', async () => {
    const first = open(true);
    expect(await screen.findByRole('link', { name: /Normal deal/ })).toHaveAttribute(
      'href',
      '/campaigns/new?type=normal',
    );
    expect(screen.getByRole('link', { name: /Barter deal/ })).toHaveAttribute(
      'href',
      '/campaigns/new?type=barter',
    );
    first.unmount();
    setSearch('type=barter');
    open(true);
    expect(await screen.findByRole('link', { name: /At a location/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Products shipped/ })).toBeInTheDocument();
  });

  it('hides the choice while barter is closed, whatever the address says', async () => {
    setSearch('type=products');
    open(false);
    expect(await screen.findByLabelText('Budget in rupees')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Barter deal/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Courier partner')).not.toBeInTheDocument();
  });
});

describe('post a barter deal', () => {
  const config = { 'GET /config': { ...CONFIG, barterOpen: true } };

  it('at a location: template, the fee on top of the money, three dates, and its own fields', async () => {
    const { api } = renderForm(
      { ...config, 'POST /deals': json(201, { deal: makeDeal('DRAFT') }) },
      null,
      'BARTER_LOCATION',
    );
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Cafe visit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Insert template' }));
    expect(screen.getByLabelText('Description')).toHaveValue(BARTER_LOCATION_DESCRIPTION_TEMPLATE);
    expect(
      screen.getByText(/You pay the ValueSkins fee ₹885\.00 plus this amount\./),
    ).toBeInTheDocument();
    const money = screen.getByLabelText(/Money for the creator/, { selector: 'input' });
    fireEvent.change(money, { target: { value: '5000' } });
    expect(screen.getByLabelText('Payment breakdown')).toHaveTextContent('₹5,885.00');
    expect(screen.queryByLabelText('Budget in rupees')).not.toBeInTheDocument();
    pickDate('f-applicationDeadline', 1);
    pickDate('f-contentUploadDeadline', 2);
    pickDate('f-dealDeadline', 3);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(api.called('POST /deals')).toHaveLength(1));
    const body = api.called('POST /deals')[0]!.body as Record<string, unknown>;
    expect(body).toMatchObject({ kind: 'BARTER_LOCATION', moneyRupees: 5000 });
    expect(Object.keys(body).sort()).toEqual([
      'applicationDeadline',
      'contentUploadDeadline',
      'dealDeadline',
      'description',
      'kind',
      'moneyRupees',
      'title',
    ]);
  });

  it('products shipped: product lines come and go, and only Apply by is a date', async () => {
    const { api } = renderForm(
      { ...config, 'POST /deals': json(201, { deal: makeDeal('DRAFT') }) },
      null,
      'BARTER_PRODUCTS',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Insert template' }));
    expect(screen.getByLabelText('Description')).toHaveValue(BARTER_PRODUCTS_DESCRIPTION_TEMPLATE);
    expect(screen.getByRole('button', { name: 'Remove product 1' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'Cotton kurta' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add a product' }));
    fireEvent.change(screen.getByLabelText('Product 2'), { target: { value: 'Dupatta' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add a product' }));
    fireEvent.change(screen.getByLabelText('Product 3'), { target: { value: 'Bag' } });
    fireEvent.change(screen.getByLabelText('Quantity of product 3'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove product 2' }));
    fireEvent.change(screen.getByLabelText('Total retail price'), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Return the products' }));
    fireEvent.change(screen.getByLabelText('Courier partner'), {
      target: { value: 'Test Courier' },
    });
    fireEvent.change(screen.getByLabelText('Ship within (days)'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Content due (days)'), { target: { value: '14' } });
    expect(document.getElementById('f-applicationDeadline')).not.toBeNull();
    expect(document.getElementById('f-contentUploadDeadline')).toBeNull();
    expect(document.getElementById('f-dealDeadline')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(api.called('POST /deals')).toHaveLength(1));
    const body = api.called('POST /deals')[0]!.body as Record<string, unknown>;
    expect(body).toMatchObject({
      kind: 'BARTER_PRODUCTS',
      moneyRupees: null,
      products: [
        { name: 'Cotton kurta', quantity: 1 },
        { name: 'Bag', quantity: 2 },
      ],
      productValueRupees: 3000,
      productDisposition: 'RETURN',
      courierPartner: 'Test Courier',
      shipWithinDays: 5,
      contentDueDays: 14,
    });
    expect(body).not.toHaveProperty('contentUploadDeadline');
    expect(body).not.toHaveProperty('dealDeadline');
    expect(body).not.toHaveProperty('budgetRupees');
  });

  it('opens a draft in the form for its kind', async () => {
    const draft = makeDeal('DRAFT', {
      kind: 'BARTER_PRODUCTS',
      creatorAmountPaise: 150_000,
      products: [{ name: 'Cotton kurta', quantity: 3 }],
      productValuePaise: 300_000,
      productDisposition: 'KEEP',
      courierPartner: 'Test Courier',
      shipWithinDays: 5,
      contentDueDays: 14,
      allowedActions: [act('EDIT_DRAFT'), act('PUBLISH')],
    });
    renderForm(config, draft);
    expect(await screen.findByText('Barter deal: Products shipped')).toBeInTheDocument();
    expect(screen.getByLabelText('Product 1')).toHaveValue('Cotton kurta');
    expect(screen.getByLabelText('Quantity of product 1')).toHaveValue('3');
    expect(screen.getByLabelText(/Money for the creator/, { selector: 'input' })).toHaveValue(
      '1,500',
    );
  });
});
