import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SHIPPING_ADDRESS_CONSENT_TEXT,
  type DealDetail,
  type DealStatus,
} from '@valueskins/shared';
import { act, DEAL_ID, makeDeal, record } from './helpers/deals';
import { renderDeal } from './helpers/dealPage';
import { nextStepLabel } from '@/lib/dealStatus';

const MASKED = { recipientInitials: 'T. C.', city: 'Testpur', state: 'Karnataka' };
const SAVED = { entered: true, masked: MASKED };
const NOT_SAVED = { entered: false, masked: null };

const ADDRESS = {
  recipientName: 'Test Creator',
  addressLine1: '1 Fake Street',
  addressLine2: null,
  city: 'Testpur',
  state: 'Karnataka',
  pinCode: '560001',
  mobile: '9000000000',
};

const shipment = {
  id: '0190a0e8-52b5-75d3-999f-4570bcd49300',
  courierName: 'Test Courier',
  trackingId: 'TRACK123',
  status: 'AWAITING_CONFIRMATION' as const,
  recordedAt: '2026-10-03T08:00:00.000Z',
  receivedAt: null,
  disputedAt: null,
  disputeReason: null,
};
const productReturn = {
  id: '0190a0e8-52b5-75d3-999f-4570bcd49400',
  courierName: 'Test Courier',
  trackingId: 'BACK456',
  status: 'AWAITING_CONFIRMATION' as const,
  recordedAt: '2026-10-12T08:00:00.000Z',
  returnedAt: null,
  disputedAt: null,
  disputeReason: null,
};

/** A products deal with ₹500.00 for the creator and products to return. */
function barter(status: DealStatus, over: Partial<DealDetail> = {}): DealDetail {
  return makeDeal(status, {
    kind: 'BARTER_PRODUCTS',
    budgetPaise: 138_500,
    creatorAmountPaise: 50_000,
    advancePaise: 0,
    finalPaise: 50_000,
    products: [{ name: 'Cotton kurta', quantity: 1 }],
    productValuePaise: 300_000,
    productDisposition: 'RETURN',
    courierPartner: 'Test Courier',
    shipWithinDays: 5,
    contentDueDays: 14,
    contentUploadDeadline: null,
    dealDeadline: null,
    commissionPaidAt: '2026-10-02T06:04:00.000Z',
    advancePaidAt: null,
    shippingAddress: NOT_SAVED,
    shipments: [],
    returns: [],
    shippingOverdue: false,
    shipByDate: null,
    productReceivedAt: null,
    ...over,
  });
}

const addressRoute = (address: typeof ADDRESS | null) => ({
  [`GET /deals/${DEAL_ID}/shipping-address`]: { entered: true, masked: MASKED, address },
});

/** The Next step panel, once the deal has loaded. */
const panel = () =>
  waitFor(() => {
    const np = document.querySelector<HTMLElement>('section.np');
    expect(np).not.toBeNull();
    return np!;
  });
const noAdvance = () => {
  expect(document.body).not.toHaveTextContent(/advance/i);
  expect(document.body).not.toHaveTextContent('30%');
  expect(document.body).not.toHaveTextContent('70%');
};

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('barter: the address', () => {
  const stored = () =>
    JSON.stringify({ ...window.localStorage }) + JSON.stringify({ ...window.sessionStorage });

  it('takes the address with consent and keeps it out of storage and the console', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m),
    );
    const deal = barter('COMMISSION_PAID', { allowedActions: [act('ENTER_ADDRESS')] });
    const { api } = renderDeal(deal, 'creator', {
      [`PUT /deals/${DEAL_ID}/shipping-address`]: {
        entered: true,
        masked: MASKED,
        address: null,
      },
    });
    expect(await screen.findByRole('heading', { name: 'Add your shipping address' })).toBeVisible();
    expect(screen.getByText('Your turn')).toBeInTheDocument();
    expect(screen.getByText('+91')).toBeInTheDocument();
    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(/^Recipient name/, ADDRESS.recipientName);
    type(/^Address line 1/, ADDRESS.addressLine1);
    type(/^City/, ADDRESS.city);
    type(/^State or union territory/, ADDRESS.state);
    type(/^PIN code/, ADDRESS.pinCode);
    type(/^Mobile number/, ADDRESS.mobile);

    fireEvent.click(screen.getByRole('button', { name: 'Save address' }));
    expect(api.called(`PUT /deals/${DEAL_ID}/shipping-address`)).toHaveLength(0);

    fireEvent.click(screen.getByLabelText(SHIPPING_ADDRESS_CONSENT_TEXT));
    expect(stored()).not.toContain(ADDRESS.mobile);
    fireEvent.click(screen.getByRole('button', { name: 'Save address' }));
    expect(await screen.findByText('Address saved')).toBeInTheDocument();
    expect(api.called(`PUT /deals/${DEAL_ID}/shipping-address`)[0]!.body).toMatchObject({
      mobile: ADDRESS.mobile,
      consent: true,
    });
    for (const secret of [ADDRESS.mobile, ADDRESS.addressLine1]) {
      expect(stored()).not.toContain(secret);
      for (const log of logs) expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
    }
  });

  it('shows the saved address masked, with Change until the brand ships', async () => {
    renderDeal(
      barter('COMMISSION_PAID', {
        shippingAddress: SAVED,
        allowedActions: [act('CHANGE_ADDRESS')],
      }),
      'creator',
    );
    const np = await panel();
    expect(np).toHaveTextContent('Shipping address saved: T. C., Testpur, Karnataka');
    expect(np).toHaveTextContent('Waiting for @test.brand to send the products');
    fireEvent.click(within(np).getByRole('button', { name: 'Change' }));
    expect(screen.getByLabelText(/^Recipient name/)).toHaveValue('');
  });
});

describe('barter: shipping', () => {
  it('tells the brand it waits for the address, with the reason it cannot ship', async () => {
    renderDeal(
      barter('COMMISSION_PAID', {
        allowedActions: [act('SHIP_PRODUCTS', 'The creator has not added an address yet.')],
      }),
      'brand',
    );
    const np = await panel();
    expect(np).toHaveTextContent("Waiting for the creator's address");
    expect(within(np).getByRole('button', { name: 'Mark as shipped' })).toBeDisabled();
    expect(np).toHaveTextContent('The creator has not added an address yet.');
    noAdvance();
  });

  it('gives the brand the address, copy buttons, the date, and records the shipment', async () => {
    const { api } = renderDeal(
      barter('COMMISSION_PAID', {
        shippingAddress: SAVED,
        shipByDate: '2026-10-07',
        shippingOverdue: true,
        allowedActions: [act('SHIP_PRODUCTS')],
      }),
      'brand',
      {
        ...addressRoute(ADDRESS),
        [`POST /deals/${DEAL_ID}/shipments`]: { shipment },
      },
    );
    expect(await screen.findByText('1 Fake Street')).toBeInTheDocument();
    expect(screen.getByText('+91 9000000000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy address' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy mobile number' })).toBeInTheDocument();
    expect(screen.getAllByText('Shipping overdue').length).toBeGreaterThan(0);
    expect(await panel()).toHaveTextContent('Ship by');
    fireEvent.change(screen.getByLabelText(/^Courier name/), { target: { value: 'Test Courier' } });
    fireEvent.change(screen.getByLabelText(/^Tracking ID/), { target: { value: 'TRACK123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as shipped' }));
    expect(await screen.findByText('Shipment recorded')).toBeInTheDocument();
    expect(api.called(`POST /deals/${DEAL_ID}/shipments`)[0]!.body).toEqual({
      courierName: 'Test Courier',
      trackingId: 'TRACK123',
    });
  });

  it('lets the creator confirm the products or report a problem', async () => {
    const deal = barter('COMMISSION_PAID', {
      shippingAddress: SAVED,
      shipments: [shipment],
      allowedActions: [
        act('CONFIRM_PRODUCTS_RECEIVED'),
        act('CHANGE_ADDRESS', 'The address cannot change once the products are shipped.'),
      ],
    });
    const { api } = renderDeal(deal, 'creator', {
      [`POST /shipments/${shipment.id}/not-received`]: { shipment, deal },
    });
    const np = await panel();
    expect(within(np).getByRole('button', { name: 'I received the products' })).toBeEnabled();
    expect(within(np).getByRole('button', { name: 'Change' })).toBeDisabled();
    expect(np).toHaveTextContent('The address cannot change once the products are shipped.');
    fireEvent.click(within(np).getByRole('button', { name: 'Not received or a problem' }));
    fireEvent.change(screen.getByLabelText(/^What happened\?/), {
      target: { value: 'Box was empty' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send to the brand' }));
    await waitFor(() =>
      expect(api.called(`POST /shipments/${shipment.id}/not-received`)[0]?.body).toEqual({
        reason: 'Box was empty',
      }),
    );
  });

  it('shows shipment history and counts the content date from receipt', async () => {
    renderDeal(
      barter('PRODUCT_RECEIVED', {
        shippingAddress: SAVED,
        shipments: [{ ...shipment, status: 'RECEIVED', receivedAt: '2026-10-05T08:00:00.000Z' }],
        productReceivedAt: '2026-10-05T08:00:00.000Z',
        contentUploadDeadline: '2026-10-19',
        dealDeadline: '2026-10-23',
        allowedActions: [act('UPLOAD_CONTENT')],
      }),
      'creator',
    );
    const np = await panel();
    expect(np).toHaveTextContent('Share your content');
    expect(np).toHaveTextContent('Content due 19 Oct 2026');
    expect(screen.getByText('TRACK123')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Shipments' })).toBeInTheDocument();
    noAdvance();
  });
});

describe('barter: after approval', () => {
  const approved = (over: Partial<DealDetail>) =>
    barter('APPROVED', {
      shippingAddress: SAVED,
      shipments: [{ ...shipment, status: 'RECEIVED' }],
      productReceivedAt: '2026-10-05T08:00:00.000Z',
      ...over,
    });

  it('shows the brand "Pay the creator" and the return, with the reason', async () => {
    renderDeal(
      approved({
        allowedActions: [
          act('PAY_FINAL'),
          act('CONFIRM_RETURN', 'The creator has not recorded a return yet.'),
        ],
      }),
      'brand',
      {
        ...addressRoute(ADDRESS),
        [`GET /deals/${DEAL_ID}/direct-payment`]: {
          stage: 'FINAL',
          amountPaise: 50_000,
          payee: { vpa: 'creator@okfakebank', name: 'Test Creator' },
          upiUri: 'upi://pay?pa=creator@okfakebank',
          blocked: null,
        },
      },
    );
    const np = await panel();
    expect(within(np).getByRole('heading', { level: 2 })).toHaveTextContent('Pay the creator');
    expect(await within(np).findByRole('button', { name: 'I have paid' })).toBeInTheDocument();
    expect(within(np).getByRole('button', { name: 'Products returned' })).toBeDisabled();
    expect(np).toHaveTextContent('The creator has not recorded a return yet.');
    noAdvance();
  });

  it('asks the creator to confirm payment received and to enter return tracking', async () => {
    renderDeal(
      approved({
        directPayments: [record({ stage: 'FINAL', amountPaise: 50_000 })],
        allowedActions: [act('CONFIRM_PAYMENT_RECEIVED'), act('RECORD_RETURN')],
      }),
      'creator',
    );
    const np = await panel();
    expect(within(np).getByRole('heading', { level: 2 })).toHaveTextContent(
      'Confirm payment received',
    );
    expect(within(np).getByRole('button', { name: 'I received it' })).toBeEnabled();
    fireEvent.click(within(np).getByRole('button', { name: 'Enter return tracking' }));
    expect(screen.getByLabelText(/^Tracking ID/)).toBeInTheDocument();
    noAdvance();
  });

  it('lets the brand confirm the return or say it did not arrive', async () => {
    const deal = approved({
      creatorAmountPaise: 0,
      finalPaise: 0,
      returns: [productReturn],
      allowedActions: [act('CONFIRM_RETURN')],
    });
    const { api } = renderDeal(deal, 'brand', {
      ...addressRoute(ADDRESS),
      [`POST /returns/${productReturn.id}/confirm`]: { productReturn, deal },
    });
    const np = await panel();
    expect(np).toHaveTextContent('Check the returned products');
    expect(within(np).getByRole('button', { name: 'Not received back' })).toBeInTheDocument();
    expect(np).not.toHaveTextContent('Pay the creator');
    fireEvent.click(within(np).getByRole('button', { name: 'Products returned' }));
    await waitFor(() =>
      expect(api.called(`POST /returns/${productReturn.id}/confirm`)).toHaveLength(1),
    );
  });

  it('completes at approval when nothing is owed', async () => {
    const before = barter('CONTENT_UPLOADED', {
      kind: 'BARTER_LOCATION',
      creatorAmountPaise: 0,
      finalPaise: 0,
      productDisposition: null,
      contentUploads: [
        { link: 'https://drive.google.com/file/d/cut-1', uploadedAt: '2026-10-08T14:15:00.000Z' },
      ],
      allowedActions: [act('APPROVE'), act('SEND_FEEDBACK')],
    });
    const after: DealDetail = {
      ...before,
      status: 'COMPLETED',
      approvedAt: '2026-10-09T08:00:00.000Z',
      completedAt: '2026-10-09T08:00:00.000Z',
      allowedActions: [],
    };
    let served = before;
    renderDeal(before, 'brand', {
      [`GET /deals/${DEAL_ID}`]: () => Response.json({ deal: served }),
      [`POST /deals/${DEAL_ID}/approve`]: () => {
        served = after;
        return Response.json({ deal: after });
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Nothing else is owed, so the deal completes now.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('This deal is complete')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('₹0.00');
    noAdvance();
  });
});

describe('barter: wording', () => {
  it('has no advance or share wording in the list labels', () => {
    expect(nextStepLabel('PAY_FINAL', 'brand', 'BARTER_LOCATION')).toBe('Pay the creator');
    expect(nextStepLabel('CONFIRM_PAYMENT', 'creator', 'BARTER_PRODUCTS')).toBe(
      'Confirm payment received',
    );
    expect(nextStepLabel('PAY_FINAL', 'brand')).toBe('Pay the final 70% by UPI');
  });

  it('says what approval leads to when money and a return are owed', async () => {
    renderDeal(
      barter('CONTENT_UPLOADED', {
        contentUploads: [
          { link: 'https://drive.google.com/file/d/cut-1', uploadedAt: '2026-10-08T14:15:00.000Z' },
        ],
        allowedActions: [act('APPROVE'), act('SEND_FEEDBACK')],
      }),
      'brand',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(
      'You will then pay ₹500.00 to the creator by UPI and get the products back.',
    );
    expect(dialog).not.toHaveTextContent(/final/i);
  });
});
