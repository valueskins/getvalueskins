import {
  BARTER_DEAL_LABEL,
  DEAL_KIND_LABELS,
  PAYMENT_RECORD_DISCLAIMER,
  PRODUCT_DISPOSITION_LABELS,
  formatInr,
  formatIst,
  formatIstDate,
  type DirectPaymentView,
  type ReturnView,
  type ShipmentView,
} from '@valueskins/shared';
import type { AdpData } from './adpData.js';
import type { Block } from './blocks.js';
import { invoiceBlocks } from './invoiceBlocks.js';

const NONE_YET = 'None yet';
const NOT_RECORDED = 'Not recorded';

function money(paise: number | null): string {
  return paise === null ? 'Not set' : formatInr(paise);
}

/** A calendar date such as 2026-10-12, shown as `12 Oct 2026`. */
function dateOnly(value: string | null): string {
  return value === null ? 'Not set' : formatIstDate(new Date(`${value}T12:00:00Z`));
}

function instant(value: Date | null): string {
  return value === null ? 'Not yet' : formatIst(value);
}

/** One line for the status column: when it was confirmed, or why it was disputed. */
function paymentStatusText(p: DirectPaymentView): string {
  if (p.status === 'CONFIRMED' && p.confirmedAt) {
    return `Confirmed ${formatIst(new Date(p.confirmedAt))}`;
  }
  if (p.status === 'DISPUTED' && p.disputedAt) {
    return `Not received ${formatIst(new Date(p.disputedAt))}: ${p.disputeReason ?? 'no reason given'}`;
  }
  return 'Awaiting the creator';
}

function shipmentStatusText(s: ShipmentView): string {
  if (s.receivedAt) return `Received ${formatIst(new Date(s.receivedAt))}`;
  if (s.disputedAt) return `Not received ${refused(s.disputedAt, s.disputeReason)}`;
  return 'Awaiting the creator';
}

function returnStatusText(r: ReturnView): string {
  if (r.returnedAt) return `Returned ${formatIst(new Date(r.returnedAt))}`;
  if (r.disputedAt) return `Not received back ${refused(r.disputedAt, r.disputeReason)}`;
  return 'Awaiting the brand';
}

function refused(at: string, reason: string | null): string {
  return `${formatIst(new Date(at))}: ${reason ?? 'no reason given'}`;
}

/** The shipments or the returns of a products deal, oldest first. */
function parcelBlocks<T extends ShipmentView | ReturnView>(
  heading: string,
  records: readonly T[],
  statusText: (record: T) => string,
): Block[] {
  return [
    { kind: 'heading', text: heading },
    records.length === 0
      ? { kind: 'text', text: `${heading}: ${NONE_YET}` }
      : {
          kind: 'table',
          head: ['Courier', 'Tracking ID', 'Recorded', 'Status'],
          widths: [0.2, 0.22, 0.23, 0.35],
          rows: records.map((p) => [
            p.courierName,
            p.trackingId,
            formatIst(new Date(p.recordedAt)),
            statusText(p),
          ]),
        },
  ];
}

/** The terms only a products deal has: what is sent, and what happens to it. */
function productTermBlocks({ deal, products }: AdpData): Block[] {
  return [
    products.length === 0
      ? { kind: 'text', text: `Products: ${NONE_YET}` }
      : {
          kind: 'table',
          head: ['Product', 'Quantity'],
          widths: [0.75, 0.25],
          alignRight: [1],
          rows: products.map((p) => [p.name, String(p.quantity)]),
        },
    {
      kind: 'row',
      label: 'Total retail price of the products',
      value: money(deal.productValuePaise),
    },
    {
      kind: 'row',
      label: 'Keep or return',
      value: deal.productDisposition
        ? PRODUCT_DISPOSITION_LABELS[deal.productDisposition]
        : 'Not set',
    },
    { kind: 'row', label: 'Courier partner', value: deal.courierPartner ?? 'Not set' },
    { kind: 'row', label: 'Ship by', value: dateOnly(deal.shipByDate) },
    { kind: 'row', label: 'Products received', value: instant(deal.productReceivedAt) },
  ];
}

function fee(paise: number | null): string {
  return paise === null ? NOT_RECORDED : formatInr(paise);
}

/** The deal record (SPEC 17), section by section. It never throws on a deal that is not finished: parts that do not exist yet say so. */
export function adpBlocks(data: AdpData, generatedAt: Date): Block[] {
  const { deal, brand, creator } = data;
  const barter = deal.kind !== 'PAID';
  const productsDeal = deal.kind === 'BARTER_PRODUCTS';
  const hasMoney = !barter || (deal.creatorAmountPaise ?? 0) > 0;
  const blocks: Block[] = [
    {
      kind: 'title',
      text: 'ValueSkins Deal Record',
      subtitle: `${deal.shortId}. Generated ${formatIst(generatedAt)}`,
    },

    { kind: 'heading', text: 'Parties' },
    { kind: 'row', label: 'Brand', value: `@${brand.username} (${brand.name})` },
    {
      kind: 'row',
      label: 'Brand Instagram user id',
      value: brand.instagramUserId ?? 'No Instagram account linked',
    },
    {
      kind: 'row',
      label: 'Brand billing name',
      value: data.brandBilling?.billingName ?? 'Not set',
    },
  ];
  if (data.brandBilling?.gstin) {
    blocks.push({ kind: 'row', label: 'Brand GSTIN', value: data.brandBilling.gstin });
  }
  blocks.push(
    {
      kind: 'row',
      label: 'Creator',
      value: creator ? `@${creator.username} (${creator.name})` : 'No creator confirmed',
    },
    {
      kind: 'row',
      label: 'Creator Instagram user id',
      value: creator
        ? (creator.instagramUserId ?? 'No Instagram account linked')
        : 'Not applicable',
    },
  );
  if (productsDeal && data.creatorPlace) {
    const { city, state } = data.creatorPlace;
    blocks.push({ kind: 'row', label: 'Creator city and state', value: `${city}, ${state}` });
  }
  blocks.push(
    { kind: 'heading', text: 'Terms' },
    {
      kind: 'row',
      label: 'Deal type',
      value: barter
        ? `${BARTER_DEAL_LABEL}, ${DEAL_KIND_LABELS[deal.kind]}`
        : DEAL_KIND_LABELS[deal.kind],
    },
    { kind: 'row', label: 'Title', value: deal.title ?? 'Not set' },
    { kind: 'text', text: deal.description ?? 'No description' },
    { kind: 'row', label: 'Budget', value: money(deal.budgetPaise) },
    { kind: 'row', label: 'Application deadline', value: dateOnly(deal.applicationDeadline) },
    {
      kind: 'row',
      label: 'Content upload deadline',
      value:
        productsDeal && deal.contentUploadDeadline === null
          ? 'Set when the products are received'
          : dateOnly(deal.contentUploadDeadline),
    },
  );
  // A products deal has no "deal ends" date (BARTER_PLAN section 2).
  if (!productsDeal) {
    blocks.push({ kind: 'row', label: 'Deal deadline', value: dateOnly(deal.dealDeadline) });
  }
  if (productsDeal) blocks.push(...productTermBlocks(data));
  blocks.push(
    { kind: 'row', label: 'Published', value: instant(deal.publishedAt) },
    { kind: 'row', label: 'Confirmed', value: instant(deal.confirmedAt) },

    { kind: 'heading', text: 'Money' },
    { kind: 'row', label: 'Budget', value: money(deal.budgetPaise) },
    { kind: 'row', label: 'ValueSkins fee base', value: money(deal.commissionBasePaise) },
    { kind: 'row', label: 'GST', value: money(deal.commissionGstPaise) },
    { kind: 'row', label: 'ValueSkins fee total', value: money(deal.commissionTotalPaise) },
  );
  if (barter) {
    blocks.push({
      kind: 'row',
      label: 'Money for the creator',
      value: hasMoney ? money(deal.creatorAmountPaise) : 'None',
    });
  } else {
    blocks.push(
      { kind: 'row', label: 'Creator amount', value: money(deal.creatorAmountPaise) },
      { kind: 'row', label: 'Advance', value: money(deal.advancePaise) },
      { kind: 'row', label: 'Final', value: money(deal.finalPaise) },
    );
  }

  const documents: Array<[string, AdpData['invoices'][keyof AdpData['invoices']]]> = [
    ['ValueSkins fee tax invoice', data.invoices.commission],
  ];
  if (!barter) {
    documents.push(
      ['Advance payment record', data.invoices.advance],
      ['Final payment record', data.invoices.final],
    );
  } else if (hasMoney) {
    documents.push(['Payment record', data.invoices.final]);
  }
  for (const [heading, snapshot] of documents) {
    blocks.push({ kind: 'pageBreak' });
    if (snapshot) {
      blocks.push({ kind: 'heading', text: heading }, ...invoiceBlocks(snapshot));
    } else {
      blocks.push({ kind: 'heading', text: heading }, { kind: 'text', text: 'Not issued.' });
    }
  }

  blocks.push(
    { kind: 'pageBreak' },
    { kind: 'heading', text: 'Delivery proof' },
    data.uploads.length === 0
      ? { kind: 'text', text: `Content links: ${NONE_YET}` }
      : {
          kind: 'table',
          head: ['Content link', 'Uploaded'],
          widths: [0.65, 0.35],
          rows: data.uploads.map((u) => [u.link, formatIst(u.uploadedAt)]),
        },
    { kind: 'row', label: 'Revisions', value: String(deal.revisionCount) },
    data.feedbacks.length === 0
      ? { kind: 'text', text: `Feedback: ${NONE_YET}` }
      : {
          kind: 'table',
          head: ['Feedback', 'Sent'],
          widths: [0.65, 0.35],
          rows: data.feedbacks.map((f) => [f.text, formatIst(f.at)]),
        },
    { kind: 'row', label: 'Final approval', value: instant(deal.approvedAt) },
  );
  if (productsDeal) {
    blocks.push(...parcelBlocks('Shipments', data.shipments, shipmentStatusText));
    if (deal.productDisposition === 'RETURN') {
      blocks.push(...parcelBlocks('Returns', data.returns, returnStatusText));
    }
  }
  blocks.push(
    { kind: 'heading', text: 'Direct payments (brand to creator, by UPI)' },
    { kind: 'text', text: PAYMENT_RECORD_DISCLAIMER },
    data.directPayments.length === 0
      ? {
          kind: 'text',
          text: hasMoney
            ? `Direct payments: ${NONE_YET}`
            : 'This deal has no money for the creator.',
        }
      : {
          kind: 'table',
          head: ['Stage', 'Amount', 'UPI reference', 'Paid to', 'Recorded', 'Status'],
          widths: [0.1, 0.14, 0.2, 0.2, 0.18, 0.18],
          alignRight: [1],
          rows: data.directPayments.map((p) => [
            barter ? 'Payment' : p.stage,
            formatInr(p.amountPaise),
            p.reference,
            p.maskedVpa,
            formatIst(new Date(p.recordedAt)),
            paymentStatusText(p),
          ]),
        },
  );

  // Section 10: for information only, never charged to anyone (SPEC 4.3).
  const feeRows: string[][] = [];
  let absorbed = 0;
  let recorded = false;
  for (const p of data.payments) {
    feeRows.push([
      `Payment: ${p.type === 'COMMISSION' ? 'ValueSkins fee' : p.type}`,
      fee(p.feePaise),
      fee(p.taxPaise),
    ]);
    if (p.feePaise !== null || p.taxPaise !== null) recorded = true;
    absorbed += (p.feePaise ?? 0) + (p.taxPaise ?? 0);
  }
  blocks.push(
    { kind: 'heading', text: 'Razorpay fees absorbed by ValueSkins (for information)' },
    feeRows.length === 0
      ? { kind: 'text', text: `Fees: ${NONE_YET}` }
      : {
          kind: 'table',
          head: ['Item', 'Fee', 'Tax on fee'],
          widths: [0.4, 0.3, 0.3],
          alignRight: [1, 2],
          rows: feeRows,
        },
    {
      kind: 'row',
      label: 'Total absorbed',
      value: recorded ? formatInr(absorbed) : NOT_RECORDED,
    },

    { kind: 'heading', text: 'Event timeline' },
    data.events.length === 0
      ? { kind: 'text', text: `Events: ${NONE_YET}` }
      : {
          kind: 'table',
          head: ['Time', 'Change', 'By', 'Note'],
          widths: [0.25, 0.3, 0.22, 0.23],
          rows: data.events.map((e) => [
            formatIst(e.at),
            e.change,
            e.actor,
            [e.note, e.refundReference ? `Refund reference: ${e.refundReference}` : null]
              .filter((part): part is string => Boolean(part))
              .join('\n'),
          ]),
        },
  );
  return blocks;
}
