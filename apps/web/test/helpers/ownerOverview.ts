import type {
  OwnerAttentionItem,
  OwnerAttentionResponse,
  OwnerDealRow,
  OwnerSummaryResponse,
} from '@valueskins/shared';

type Period = OwnerSummaryResponse['current'];

export const PERIOD: Period = {
  netRevenuePaise: 291_661,
  revenuePaise: 300_000,
  gstPaise: 40_500,
  razorpayFeesPaise: 8_339,
  totalDealValuePaise: 3_833_300,
  paidDeals: 4,
  dealsByKind: { PAID: 2, BARTER_LOCATION: 1, BARTER_PRODUCTS: 1 },
  takeRatePercent: 7.5,
  takeRateAllPercent: 7.8,
  completionRatePercent: 50,
};

export const PREVIOUS: Period = {
  netRevenuePaise: 145_830,
  revenuePaise: 150_000,
  gstPaise: 27_000,
  razorpayFeesPaise: 4_170,
  totalDealValuePaise: 3_833_300,
  paidDeals: 2,
  dealsByKind: { PAID: 2, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
  takeRatePercent: 7.5,
  takeRateAllPercent: 7.5,
  completionRatePercent: 100,
};

/** Two days of the series: enough for the chart to be drawn. */
export const POINTS: OwnerSummaryResponse['series']['points'] = [
  {
    start: '2026-10-01',
    paidDeals: 1,
    totalDealValuePaise: 1_000_000,
    revenuePaise: 75_000,
    gstPaise: 13_500,
    creatorsEarnedPaise: 911_500,
    netRevenuePaise: 72_900,
    takeRatePercent: 7.5,
    takeRateAllPercent: 7.5,
    completionRatePercent: null,
  },
  {
    start: '2026-10-02',
    paidDeals: 3,
    totalDealValuePaise: 2_833_300,
    revenuePaise: 225_000,
    gstPaise: 27_000,
    creatorsEarnedPaise: 2_581_300,
    netRevenuePaise: 218_761,
    takeRatePercent: 7.5,
    takeRateAllPercent: 7.9,
    completionRatePercent: 50,
  },
];

/** A complete GET /owner/summary answer. Override any part. */
export function summary(over: Partial<OwnerSummaryResponse> = {}): OwnerSummaryResponse {
  return {
    kind: 'ALL',
    range: { from: null, to: null },
    cards: {
      paidDeals: 4,
      dealsByKind: PERIOD.dealsByKind,
      totalDealValuePaise: 3_833_300,
      creatorsEarnedPaise: 3_492_800,
      revenuePaise: 300_000,
      gstPaise: 40_500,
      brandsPaidPaise: 340_500,
      averageBudgetPaise: 958_325,
      averageFeePaise: 85_125,
      cancelledAfterFeeCount: 1,
      razorpayFeesPaise: 8_339,
      netPaise: 291_661,
    },
    months: [
      {
        month: '2026-10',
        paidDeals: 4,
        totalDealValuePaise: 3_833_300,
        creatorsEarnedPaise: 3_492_800,
        revenuePaise: 300_000,
        gstPaise: 40_500,
        razorpayFeesPaise: 8_339,
        netPaise: 291_661,
      },
    ],
    previousRange: null,
    current: PERIOD,
    previous: PREVIOUS,
    series: { bucket: 'day', points: POINTS },
    ...over,
  } as OwnerSummaryResponse;
}

/** A summary with no fee paid in the range. */
export function emptySummary(over: Partial<OwnerSummaryResponse> = {}): OwnerSummaryResponse {
  const none: Period = {
    netRevenuePaise: 0,
    revenuePaise: 0,
    gstPaise: 0,
    razorpayFeesPaise: 0,
    totalDealValuePaise: 0,
    paidDeals: 0,
    dealsByKind: { PAID: 0, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
    takeRatePercent: null,
    takeRateAllPercent: null,
    completionRatePercent: null,
  };
  const base = summary();
  return summary({
    cards: {
      ...base.cards,
      paidDeals: 0,
      dealsByKind: none.dealsByKind,
      totalDealValuePaise: 0,
      creatorsEarnedPaise: 0,
      revenuePaise: 0,
      gstPaise: 0,
      brandsPaidPaise: 0,
      averageBudgetPaise: 0,
      averageFeePaise: 0,
      cancelledAfterFeeCount: 0,
      razorpayFeesPaise: 0,
      netPaise: 0,
    },
    months: [],
    current: none,
    previous: null,
    series: { bucket: 'month', points: [] },
    ...over,
  });
}

export const NO_ATTENTION: OwnerAttentionResponse = { kind: 'ALL', items: [] };

export function attention(
  items: Partial<OwnerAttentionItem>[],
  kind: OwnerAttentionResponse['kind'] = 'ALL',
): OwnerAttentionResponse {
  return {
    kind,
    items: items.map((i) => ({
      type: 'OPEN_DISPUTES',
      group: null,
      count: 1,
      amountPaise: null,
      dealIds: ['deal-1'],
      ...i,
    })),
  };
}

/** A deal row of the owner list. Override any part. */
export function dealRow(over: Partial<OwnerDealRow> = {}): OwnerDealRow {
  return {
    id: 'deal-1',
    shortId: 'VS7K2M9P',
    title: 'Test kurta reel',
    status: 'COMPLETED',
    hidden: false,
    hiddenAt: null,
    brand: { username: 'testbrand', name: 'Test Brand', billingName: null, gstin: null },
    creator: { username: 'testcreator', name: 'Test Creator' },
    applicationCount: 3,
    kind: 'PAID',
    productDisposition: null,
    productLineCount: 0,
    latestShipmentStatus: null,
    latestReturnStatus: null,
    budgetPaise: 1_000_000,
    creatorAmountPaise: 925_000,
    advancePaise: 277_500,
    finalPaise: 647_500,
    commissionBasePaise: 75_000,
    commissionGstPaise: 13_500,
    commissionTotalPaise: 88_500,
    createdAt: '2026-09-28T05:00:00.000Z',
    publishedAt: '2026-09-29T05:00:00.000Z',
    confirmedAt: '2026-10-01T05:00:00.000Z',
    commissionPaidAt: '2026-10-02T06:04:00.000Z',
    advancePaidAt: '2026-10-03T06:04:00.000Z',
    completedAt: '2026-10-08T06:04:00.000Z',
    invoices: [],
    razorpayFeePaise: null,
    netPaise: null,
    razorpayFeeUnavailable: false,
    ...over,
  } as OwnerDealRow;
}

/** The routes the Overview tab calls, with sensible answers. Override any. */
export function overviewRoutes(over: Record<string, unknown> = {}) {
  return {
    'GET /owner/me': { ok: true },
    'GET /owner/summary': summary(),
    'GET /owner/attention': NO_ATTENTION,
    'GET /owner/deals': { kind: 'ALL', items: [], nextCursor: null, total: 0 },
    ...over,
  };
}

/** A GET /owner/health answer with nothing wrong. */
export const EMPTY_HEALTH = {
  kind: 'ALL',
  range: { from: null, to: null },
  openDisputes: { total: 0, rows: [] },
  failedPayments: { total: 0, rows: [] },
  notReceived: { total: 0, rows: [] },
  failedEmails: { total: 0, byProvider: [], rows: [] },
  webhooks: { withError: 1, neverProcessed: 0, rows: [] },
  shippingOverdue: { total: 0, rows: [] },
  productsNotReceived: { total: 0, rows: [] },
  returnsNotReceived: { total: 0, rows: [] },
  addressMissing: { total: 0, rows: [] },
};
