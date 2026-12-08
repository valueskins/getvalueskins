import { describe, expect, it } from 'vitest';
import { UPLOAD_AFTER_PRODUCTS_RECEIVED } from './copy.js';
import { computeDealActions, type DealActionsInput } from './dealActions.js';
import { DEAL_NEXT_STEPS, computeDealTurn, dueStageFor, isYourTurn } from './dealTurn.js';
import { DEAL_STATUSES, type DealStatus } from './dealStateMachine.js';

const DOING = new Set([
  'ENTER_ADDRESS',
  'SHIP_PRODUCTS',
  'CONFIRM_PRODUCTS_RECEIVED',
  'PUBLISH',
  'CONFIRM_CREATOR',
  'PAY_COMMISSION',
  'PAY_ADVANCE',
  'PAY_FINAL',
  'CONFIRM_PAYMENT_RECEIVED',
  'UPLOAD_CONTENT',
  'SEND_FEEDBACK',
  'APPROVE',
]);

describe('computeDealTurn', () => {
  const turn = (status: DealStatus, applicantCount = 1, pendingRecord = false) =>
    computeDealTurn({ status, applicantCount, pendingRecord });

  it.each([
    ['DRAFT', 'PUBLISH', 'BRAND'],
    ['CONFIRMED', 'PAY_FEE', 'BRAND'],
    ['ADVANCE_PAID', 'UPLOAD_CONTENT', 'CREATOR'],
    ['CONTENT_UPLOADED', 'REVIEW_CONTENT', 'BRAND'],
    ['REVISION_REQUESTED', 'UPLOAD_CONTENT', 'CREATOR'],
  ] as const)('%s: %s by the %s', (status, nextStep, actor) => {
    expect(turn(status)).toEqual({ nextStep, actor });
  });

  it('OPEN: the brand confirms once there are applicants, until then nobody', () => {
    expect(turn('OPEN', 2)).toEqual({ nextStep: 'CONFIRM_CREATOR', actor: 'BRAND' });
    expect(turn('OPEN', 0)).toEqual({ nextStep: 'WAIT_FOR_APPLICANTS', actor: null });
  });

  it.each([
    ['COMMISSION_PAID', 'PAY_ADVANCE'],
    ['APPROVED', 'PAY_FINAL'],
  ] as const)(
    '%s: the brand pays (%s), the creator confirms once a payment is recorded',
    (status, pay) => {
      expect(turn(status, 0, false)).toEqual({ nextStep: pay, actor: 'BRAND' });
      expect(turn(status, 0, true)).toEqual({ nextStep: 'CONFIRM_PAYMENT', actor: 'CREATOR' });
    },
  );

  it('COMPLETED and CANCELLED: nobody', () => {
    expect(turn('COMPLETED')).toEqual({ nextStep: null, actor: null });
    expect(turn('CANCELLED')).toEqual({ nextStep: null, actor: null });
  });

  it('every next step is a known code', () => {
    for (const status of DEAL_STATUSES) {
      for (const pendingRecord of [false, true]) {
        for (const applicantCount of [0, 3]) {
          const { nextStep } = turn(status, applicantCount, pendingRecord);
          if (nextStep !== null) expect(DEAL_NEXT_STEPS).toContain(nextStep);
        }
      }
    }
  });

  it('isYourTurn is true only for the actor', () => {
    expect(isYourTurn(turn('CONFIRMED'), 'BRAND')).toBe(true);
    expect(isYourTurn(turn('CONFIRMED'), 'CREATOR')).toBe(false);
    expect(isYourTurn(turn('COMPLETED'), 'BRAND')).toBe(false);
    expect(isYourTurn(turn('COMPLETED'), 'CREATOR')).toBe(false);
  });
});

describe('dueStageFor', () => {
  it('is the advance while the fee is paid and the final once approved', () => {
    expect(dueStageFor('COMMISSION_PAID')).toBe('ADVANCE');
    expect(dueStageFor('APPROVED')).toBe('FINAL');
    for (const status of DEAL_STATUSES) {
      if (status !== 'COMMISSION_PAID' && status !== 'APPROVED') {
        expect(dueStageFor(status)).toBeNull();
      }
    }
  });
});

/**
 * The turn table and the permission rule must not drift: whoever the table names has an enabled
 * "doing" action in computeDealActions, and the other party has none. The only gaps are the
 * documented blocked cases, where the action is listed but disabled with a reason.
 */
describe('computeDealTurn agrees with computeDealActions', () => {
  const actionsFor = (
    viewer: DealActionsInput['viewer'],
    status: DealStatus,
    applicantCount: number,
    pendingRecord: boolean,
  ) =>
    computeDealActions({
      status,
      viewer,
      applicationsOpen: true,
      applicationCount: applicantCount,
      hasApplied: false,
      payoutSet: true,
      uploadCount: 1,
      hasCreator: status !== 'DRAFT' && status !== 'OPEN',
      creatorPayout: 'SET',
      hasOpenDispute: false,
      pendingRecord,
      hasBilling: true,
      publishIssues: [],
      paymentsOpen: true,
      postingOpen: true,
    }).filter((a) => a.enabled && DOING.has(a.action));

  for (const status of DEAL_STATUSES) {
    for (const pendingRecord of [false, true]) {
      for (const applicantCount of [0, 2]) {
        // A pending record only exists while a payment is due.
        if (pendingRecord && status !== 'COMMISSION_PAID' && status !== 'APPROVED') continue;
        it(`${status}, ${applicantCount} applicants, pending record ${pendingRecord}`, () => {
          const t = computeDealTurn({ status, applicantCount, pendingRecord });
          const brand = actionsFor('BRAND_OWNER', status, applicantCount, pendingRecord);
          const creator = actionsFor('CONFIRMED_CREATOR', status, applicantCount, pendingRecord);
          expect(brand.length > 0).toBe(isYourTurn(t, 'BRAND'));
          expect(creator.length > 0).toBe(isYourTurn(t, 'CREATOR'));
          // Never both at once.
          expect(brand.length > 0 && creator.length > 0).toBe(false);
        });
      }
    }
  }
});

describe('barter deals: the turn is in step with the actions', () => {
  const KINDS = ['BARTER_LOCATION', 'BARTER_PRODUCTS'] as const;
  const actionsFor = (
    viewer: DealActionsInput['viewer'],
    kind: (typeof KINDS)[number],
    hasMoney: boolean,
    status: DealStatus,
    pendingRecord: boolean,
  ) =>
    computeDealActions({
      status,
      kind,
      needsPayout: hasMoney,
      barterOpen: true,
      viewer,
      applicationsOpen: true,
      applicationCount: 2,
      hasApplied: false,
      payoutSet: true,
      uploadCount: 1,
      hasCreator: status !== 'DRAFT' && status !== 'OPEN',
      creatorPayout: 'SET',
      hasOpenDispute: false,
      pendingRecord,
      hasBilling: true,
      publishIssues: [],
      paymentsOpen: true,
      postingOpen: true,
    });

  for (const kind of KINDS) {
    for (const hasMoney of [false, true]) {
      for (const status of DEAL_STATUSES) {
        // The barter fee is not open yet, so nobody can act on a confirmed barter deal.
        if (status === 'CONFIRMED') continue;
        for (const pendingRecord of [false, true]) {
          if (pendingRecord && !(status === 'APPROVED' && hasMoney)) continue;
          it(`${kind}, money ${hasMoney}, ${status}, pending record ${pendingRecord}`, () => {
            const t = computeDealTurn({
              status,
              kind,
              hasMoney,
              applicantCount: 2,
              pendingRecord,
            });
            const doing = (viewer: DealActionsInput['viewer']) =>
              actionsFor(viewer, kind, hasMoney, status, pendingRecord).filter(
                (a) => a.enabled && DOING.has(a.action),
              ).length > 0;
            expect(doing('BRAND_OWNER')).toBe(isYourTurn(t, 'BRAND'));
            expect(doing('CONFIRMED_CREATOR')).toBe(isYourTurn(t, 'CREATOR'));
          });
        }
      }
    }

    it(`${kind} never offers an advance, in any status`, () => {
      expect(dueStageFor('COMMISSION_PAID', kind)).toBeNull();
      for (const status of DEAL_STATUSES) {
        const actions = actionsFor('BRAND_OWNER', kind, true, status, false);
        expect(actions.map((a) => a.action)).not.toContain('PAY_ADVANCE');
      }
    });
  }

  it('tells a products creator why content cannot be shared yet', () => {
    const actions = actionsFor(
      'CONFIRMED_CREATOR',
      'BARTER_PRODUCTS',
      false,
      'COMMISSION_PAID',
      false,
    );
    expect(actions.find((a) => a.action === 'UPLOAD_CONTENT')).toMatchObject({
      enabled: false,
      reason: UPLOAD_AFTER_PRODUCTS_RECEIVED,
    });
  });
});

describe('the shipping address on a products deal', () => {
  const at = (hasAddress: boolean) =>
    computeDealTurn({
      status: 'COMMISSION_PAID',
      kind: 'BARTER_PRODUCTS',
      applicantCount: 1,
      pendingRecord: false,
      hasAddress,
    });

  it('is the creator turn until it is given, then the brand ships', () => {
    expect(at(false)).toEqual({ nextStep: 'ENTER_ADDRESS', actor: 'CREATOR' });
    expect(at(true)).toEqual({ nextStep: 'SHIP_PRODUCTS', actor: 'BRAND' });
  });

  it.each([
    [false, null],
    [true, null],
    [true, 'AWAITING_CONFIRMATION'],
    [true, 'NOT_RECEIVED'],
  ] as const)('the turn and the actions agree: address %s, shipment %s', (hasAddress, latest) => {
    const turn = computeDealTurn({
      status: 'COMMISSION_PAID',
      kind: 'BARTER_PRODUCTS',
      applicantCount: 1,
      pendingRecord: false,
      hasAddress,
      latestShipment: latest,
    });
    const doing = (viewer: DealActionsInput['viewer']) =>
      computeDealActions({
        status: 'COMMISSION_PAID',
        kind: 'BARTER_PRODUCTS',
        viewer,
        hasAddress,
        latestShipment: latest,
        applicationsOpen: false,
        applicationCount: 1,
        hasApplied: false,
        payoutSet: true,
        uploadCount: 0,
        hasCreator: true,
        creatorPayout: 'SET',
        hasOpenDispute: false,
        pendingRecord: false,
        hasBilling: true,
        publishIssues: [],
        paymentsOpen: true,
        postingOpen: true,
      }).some((a) => a.enabled && DOING.has(a.action));
    expect(doing('BRAND_OWNER')).toBe(isYourTurn(turn, 'BRAND'));
    expect(doing('CONFIRMED_CREATOR')).toBe(isYourTurn(turn, 'CREATOR'));
  });
});

describe('an approved deal that waits for a return (docs/BARTER_PLAN.md section 6)', () => {
  const turn = (
    viewer: 'BRAND' | 'CREATOR',
    overrides: Partial<Parameters<typeof computeDealTurn>[0]> = {},
  ) =>
    computeDealTurn({
      status: 'APPROVED',
      kind: 'BARTER_PRODUCTS',
      applicantCount: 1,
      pendingRecord: false,
      mustReturn: true,
      viewer,
      ...overrides,
    });

  it('gives each side its own step while both are open', () => {
    expect(turn('BRAND')).toEqual({ nextStep: 'PAY_FINAL', actor: 'BRAND' });
    expect(turn('CREATOR')).toEqual({ nextStep: 'RECORD_RETURN', actor: 'CREATOR' });
    const waiting = { latestReturn: 'AWAITING_CONFIRMATION' } as const;
    expect(turn('BRAND', waiting)).toEqual({ nextStep: 'PAY_FINAL', actor: 'BRAND' });
    // The creator has nothing of their own, so both see the money first.
    expect(turn('CREATOR', waiting)).toEqual({ nextStep: 'PAY_FINAL', actor: 'BRAND' });
  });

  it('puts the money first when one side has both', () => {
    expect(turn('CREATOR', { pendingRecord: true })).toEqual({
      nextStep: 'CONFIRM_PAYMENT',
      actor: 'CREATOR',
    });
  });

  it.each([{ moneyConfirmed: true }, { hasMoney: false }])(
    'is the return alone with %o',
    (done) => {
      expect(turn('BRAND', done)).toEqual({ nextStep: 'RECORD_RETURN', actor: 'CREATOR' });
      expect(turn('BRAND', { ...done, latestReturn: 'NOT_RECEIVED' }).nextStep).toBe(
        'RECORD_RETURN',
      );
      expect(turn('CREATOR', { ...done, latestReturn: 'AWAITING_CONFIRMATION' })).toEqual({
        nextStep: 'CONFIRM_RETURN',
        actor: 'BRAND',
      });
    },
  );

  it('is the money alone once the products are back', () => {
    expect(turn('CREATOR', { latestReturn: 'RETURNED' })).toEqual({
      nextStep: 'PAY_FINAL',
      actor: 'BRAND',
    });
  });
});
