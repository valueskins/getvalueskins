import { describe, expect, it } from 'vitest';
import { DEAL_STATUSES, type DealStatus } from './dealStateMachine.js';
import {
  currentStepNumber,
  dealStep,
  dealSteps,
  STEP_LABELS,
  type StepDates,
} from './dealSteps.js';

const T = {
  publishedAt: '2026-10-01T02:35:00.000Z',
  confirmedAt: '2026-10-02T05:50:00.000Z',
  commissionPaidAt: '2026-10-02T06:04:00.000Z',
  advancePaidAt: '2026-10-03T08:45:00.000Z',
  contentUploadedAt: '2026-10-05T10:00:00.000Z',
  approvedAt: '2026-10-11T04:30:00.000Z',
  completedAt: '2026-10-11T12:35:00.000Z',
};

const NONE = {
  publishedAt: null,
  confirmedAt: null,
  commissionPaidAt: null,
  advancePaidAt: null,
  contentUploadedAt: null,
  approvedAt: null,
  completedAt: null,
};

/** A deal in `status` with every timestamp a deal in that status would have. */
function at(status: DealStatus, over: Partial<StepDates> = {}): StepDates {
  const order: Array<keyof typeof T> = [
    'publishedAt',
    'confirmedAt',
    'commissionPaidAt',
    'advancePaidAt',
    'contentUploadedAt',
    'approvedAt',
    'completedAt',
  ];
  const reached: Record<Exclude<DealStatus, 'CANCELLED'>, number> = {
    DRAFT: 0,
    OPEN: 1,
    CONFIRMED: 2,
    COMMISSION_PAID: 3,
    ADVANCE_PAID: 4,
    PRODUCT_RECEIVED: 4,
    CONTENT_UPLOADED: 5,
    REVISION_REQUESTED: 5,
    APPROVED: 6,
    COMPLETED: 7,
  };
  const n = status === 'CANCELLED' ? 0 : reached[status];
  const dates = Object.fromEntries(order.map((k, i) => [k, i < n ? T[k] : null]));
  return { ...NONE, ...dates, status, ...over } as StepDates;
}

const states = (d: StepDates) => dealSteps(d).map((s) => s.state);

describe('dealStep', () => {
  it('maps every status to a step on the 9-step bar, and CANCELLED to none', () => {
    const expected: Record<DealStatus, number | null> = {
      DRAFT: 1,
      OPEN: 2,
      CONFIRMED: 3,
      COMMISSION_PAID: 4,
      ADVANCE_PAID: 5,
      PRODUCT_RECEIVED: 5,
      CONTENT_UPLOADED: 6,
      REVISION_REQUESTED: 6,
      APPROVED: 8,
      COMPLETED: 9,
      CANCELLED: null,
    };
    for (const status of DEAL_STATUSES) expect(dealStep(status)).toBe(expected[status]);
  });

  it('agrees with the bar for every live status', () => {
    for (const status of DEAL_STATUSES) {
      if (status === 'CANCELLED') continue;
      expect(currentStepNumber(dealSteps(at(status)))).toBe(dealStep(status));
    }
  });

  it('has 9 labels', () => {
    expect(STEP_LABELS).toHaveLength(9);
  });
});

describe('dealSteps', () => {
  it('marks done, current and to do from the status', () => {
    expect(states(at('OPEN'))).toEqual([
      'done',
      'current',
      'todo',
      'todo',
      'todo',
      'todo',
      'todo',
      'todo',
      'todo',
    ]);
    expect(states(at('COMPLETED')).every((s) => s === 'done')).toBe(true);
  });

  it('keeps changes requested on Review, never moving back', () => {
    expect(states(at('REVISION_REQUESTED'))).toEqual(states(at('CONTENT_UPLOADED')));
  });

  it('stops a cancelled deal where its timestamps end, at every point', () => {
    const cases: Array<[Partial<StepDates>, number]> = [
      [{}, 1],
      [{ publishedAt: T.publishedAt }, 2],
      [{ publishedAt: T.publishedAt, confirmedAt: T.confirmedAt }, 3],
      [
        { ...T, advancePaidAt: null, contentUploadedAt: null, approvedAt: null, completedAt: null },
        4,
      ],
      [{ ...T, contentUploadedAt: null, approvedAt: null, completedAt: null }, 5],
      [{ ...T, approvedAt: null, completedAt: null }, 6],
      [{ ...T, completedAt: null }, 8],
    ];
    for (const [dates, stoppedAt] of cases) {
      const steps = dealSteps({ ...NONE, ...dates, status: 'CANCELLED' });
      expect(currentStepNumber(steps)).toBe(stoppedAt);
      expect(steps[stoppedAt - 1]!.state).toBe('stopped');
      expect(steps.slice(stoppedAt).every((s) => s.state === 'void')).toBe(true);
    }
  });

  it('dates the finished steps only', () => {
    const steps = dealSteps(at('COMMISSION_PAID'));
    expect(steps[0]!.at).toBe(T.publishedAt);
    expect(steps[2]!.at).toBe(T.commissionPaidAt);
    expect(steps[3]!.at).toBeNull();
  });
});

describe('barter steps (docs/BARTER_PLAN.md sections 4 to 7)', () => {
  const labels = (d: StepDates) => dealSteps(d).map((s) => s.label);
  const current = (d: StepDates) => dealSteps(d).find((s) => s.state === 'current')?.label;
  const location = (status: DealStatus, over: Partial<StepDates> = {}) =>
    at(status, { kind: 'BARTER_LOCATION', advancePaidAt: null, creatorAmountPaise: 0, ...over });
  const products = (status: DealStatus, over: Partial<StepDates> = {}) =>
    at(status, {
      kind: 'BARTER_PRODUCTS',
      advancePaidAt: null,
      creatorAmountPaise: 0,
      productDisposition: 'KEEP',
      ...over,
    });
  const SHIPPED = { status: 'AWAITING_CONFIRMATION', recordedAt: T.advancePaidAt } as const;
  const PAID = { stage: 'FINAL', status: 'CONFIRMED', confirmedAt: T.completedAt } as const;
  const BACK = { status: 'RETURNED', returnedAt: T.completedAt } as const;
  const approved = {
    publishedAt: T.publishedAt,
    confirmedAt: T.confirmedAt,
    commissionPaidAt: T.commissionPaidAt,
    contentUploadedAt: T.contentUploadedAt,
    approvedAt: T.approvedAt,
  };

  it('lists the steps of a location deal, with the payment only when there is money', () => {
    const base = ['Posted', 'Creator confirmed', 'Fee paid', 'Content shared', 'Review'];
    expect(labels(location('OPEN'))).toEqual([...base, 'Completed']);
    expect(labels(location('OPEN', { creatorAmountPaise: 50000 }))).toEqual([
      ...base,
      'Payment confirmed',
      'Completed',
    ]);
  });

  it('lists the steps of a products deal, with the return only when needed', () => {
    const steps = labels(
      products('OPEN', { creatorAmountPaise: 50000, productDisposition: 'RETURN' }),
    );
    expect(steps).toEqual([
      'Posted',
      'Creator confirmed',
      'Fee paid',
      'Address added',
      'Products shipped',
      'Products received',
      'Content shared',
      'Review',
      'Payment confirmed',
      'Products returned',
      'Completed',
    ]);
    expect(labels(products('OPEN'))).not.toContain('Products returned');
    expect(labels(products('OPEN'))).not.toContain('Payment confirmed');
  });

  it('never has an advance step', () => {
    expect(labels(products('COMMISSION_PAID'))).not.toContain('Advance confirmed');
  });

  it('moves from the address to the shipment to the receipt', () => {
    const entered = { shippingAddress: { entered: true } };
    expect(current(products('COMMISSION_PAID'))).toBe('Address added');
    expect(current(products('COMMISSION_PAID', entered))).toBe('Products shipped');
    expect(current(products('COMMISSION_PAID', { ...entered, shipments: [SHIPPED] }))).toBe(
      'Products received',
    );
    expect(
      current(
        products('COMMISSION_PAID', {
          ...entered,
          shipments: [{ ...SHIPPED, status: 'NOT_RECEIVED' }],
        }),
      ),
    ).toBe('Products shipped');
    expect(current(products('PRODUCT_RECEIVED', { productReceivedAt: T.advancePaidAt }))).toBe(
      'Content shared',
    );
  });

  it('takes the payment and the return in either order', () => {
    const both = (over: Partial<StepDates>) =>
      dealSteps(
        products('APPROVED', {
          ...approved,
          creatorAmountPaise: 50000,
          productDisposition: 'RETURN',
          productReceivedAt: T.advancePaidAt,
          ...over,
        }),
      ).slice(-3);
    expect(both({}).map((s) => s.state)).toEqual(['current', 'todo', 'todo']);
    expect(both({ returns: [BACK] }).map((s) => s.state)).toEqual(['current', 'done', 'todo']);
    expect(both({ directPayments: [PAID] }).map((s) => s.state)).toEqual([
      'done',
      'current',
      'todo',
    ]);
  });

  it('finishes every step of a completed deal', () => {
    const steps = dealSteps(location('COMPLETED', { ...approved, completedAt: T.completedAt }));
    expect(steps.every((s) => s.state === 'done')).toBe(true);
  });

  it('stops a cancelled deal at the first unfinished step', () => {
    const steps = dealSteps(
      products('CANCELLED', {
        publishedAt: T.publishedAt,
        confirmedAt: T.confirmedAt,
        commissionPaidAt: T.commissionPaidAt,
        shippingAddress: { entered: true },
      }),
    );
    expect(steps[4]).toMatchObject({ label: 'Products shipped', state: 'stopped' });
    expect(steps.slice(5).every((s) => s.state === 'void')).toBe(true);
  });
});
