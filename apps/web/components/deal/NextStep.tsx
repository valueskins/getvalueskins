'use client';

import { formatInr, mustReturnProducts, type DealDetail, type DealTurn } from '@valueskins/shared';
import {
  actionOf,
  at,
  isBarter,
  lastNotReceived,
  moneyConfirmed,
  pendingRecord,
  reasonOf,
  turnOf,
  type Viewer,
} from '@/lib/dealView';
import { longDate } from '@/lib/deadlines';
import { formatFullDayTime } from '@/lib/dealFormat';
import { Button } from '@/components/ui/Button';
import { Badge, type BadgeKind } from '@/components/ui/Callout';
import { cx } from '@/components/ui/cx';
import { Money } from '@/components/ui/Money';
import { NO_MONEY_TEXT } from './BarterTerms';
import { CreatorAmounts } from './CreatorAmounts';
import { DeadlineBadge } from './DeadlineBadge';
import { DocumentLink } from './DocumentLink';
import { PaymentRecord } from './PaymentRecord';
import { AddressPanel } from './panels/AddressPanel';
import { ApplicantsPanel } from './panels/ApplicantsPanel';
import { ApplyPanel } from './panels/ApplyPanel';
import { ConfirmReceivedPanel } from './panels/ConfirmReceivedPanel';
import { FeePanel } from './panels/FeePanel';
import { ProductsReceivedPanel } from './panels/ProductsReceivedPanel';
import { ConfirmReturnPanel, RecordReturnPanel } from './panels/ReturnPanels';
import { LatestLink, ReviewPanel } from './panels/ReviewPanel';
import { ShareContentPanel } from './panels/ShareContentPanel';
import { ShipPanel } from './panels/ShipPanel';
import { UpiPayPanel } from './panels/UpiPayPanel';

type PanelKey =
  | 'apply'
  | 'applicants'
  | 'payFee'
  | 'upi'
  | 'waitConfirm'
  | 'waitShare'
  | 'review'
  | 'waitPick'
  | 'waitFee'
  | 'waitPay'
  | 'confirmPay'
  | 'share'
  | 'waitReview'
  | 'address'
  | 'waitAddress'
  | 'ship'
  | 'waitShip'
  | 'received'
  | 'waitReceived'
  | 'approved'
  | 'completed'
  | 'cancelled'
  | 'none';

/** Which Next step panel this person sees (the DlMap board). */
export function panelFor(deal: DealDetail, viewer: Viewer): PanelKey {
  const s = deal.status;
  if (s === 'CANCELLED') return 'cancelled';
  if (s === 'COMPLETED') return 'completed';
  if (viewer === 'other') return s === 'OPEN' ? 'apply' : 'none';
  // A barter deal after the fee: whose turn it is comes from the shared rule (SPEC 5.5).
  if (isBarter(deal) && (s === 'COMMISSION_PAID' || s === 'PRODUCT_RECEIVED' || s === 'APPROVED')) {
    if (s === 'APPROVED') return 'approved';
    const mine = viewer === 'brand';
    switch (turnOf(deal, viewer).nextStep) {
      case 'ENTER_ADDRESS':
        return mine ? 'waitAddress' : 'address';
      case 'SHIP_PRODUCTS':
        return mine ? 'ship' : 'waitShip';
      case 'CONFIRM_PRODUCTS_RECEIVED':
        return mine ? 'waitReceived' : 'received';
      case 'UPLOAD_CONTENT':
        return mine ? 'waitShare' : 'share';
      default:
        return 'none';
    }
  }
  const pending = pendingRecord(deal) !== null;
  if (viewer === 'brand') {
    switch (s) {
      case 'OPEN':
        return 'applicants';
      case 'CONFIRMED':
        return 'payFee';
      case 'COMMISSION_PAID':
      case 'APPROVED':
        return pending ? 'waitConfirm' : 'upi';
      case 'ADVANCE_PAID':
      case 'REVISION_REQUESTED':
        return 'waitShare';
      case 'CONTENT_UPLOADED':
        return 'review';
      default:
        return 'none';
    }
  }
  switch (s) {
    case 'CONFIRMED':
      return 'waitFee';
    case 'COMMISSION_PAID':
    case 'APPROVED':
      return pending ? 'confirmPay' : 'waitPay';
    case 'ADVANCE_PAID':
    case 'REVISION_REQUESTED':
      return 'share';
    case 'CONTENT_UPLOADED':
      return 'waitReview';
    default:
      return 'none';
  }
}

const YOUR_TURN: PanelKey[] = [
  'applicants',
  'payFee',
  'upi',
  'confirmPay',
  'share',
  'review',
  'apply',
  'address',
  'ship',
  'received',
];

function texts(deal: DealDetail, key: PanelKey): [string, string] {
  const U = deal.creator ? at(deal.creator.username) : 'the creator';
  const BU = at(deal.brand.username);
  const fin = deal.status === 'APPROVED';
  const amt = formatInr((fin ? deal.finalPaise : deal.advancePaise) ?? 0);
  const advance = formatInr(deal.advancePaise ?? 0);
  const notReceived = lastNotReceived(deal) !== null;
  const changes = deal.status === 'REVISION_REQUESTED';
  const late = deal.contentOverdue;
  const due = deal.contentUploadDeadline ? longDate(deal.contentUploadDeadline) : 'the due date';
  const barter = isBarter(deal);
  const money = deal.creatorAmountPaise ?? 0;
  switch (key) {
    case 'apply':
      if (barter) {
        return [
          'Apply to this deal',
          'The brand sets the terms. Read the brief, then apply if it suits you.',
        ];
      }
      return [
        'Apply to this deal',
        'The amount is fixed by the brand. Read the brief, then apply if it suits you.',
      ];
    case 'applicants': {
      const n = deal.applicationCount ?? 0;
      const close = deal.applicationDeadline
        ? `Applications close ${longDate(deal.applicationDeadline)}, 11:59 pm IST, and you can still confirm someone after that.`
        : 'You can confirm someone after applications close too.';
      return [
        'Confirm one creator',
        `${n === 0 ? 'No one has applied yet.' : `${n} ${n === 1 ? 'has' : 'have'} applied.`} ${close}`,
      ];
    }
    case 'payFee':
      if (barter) {
        const later =
          money > 0
            ? ` You pay them ${formatInr(money)} by UPI after you approve the content.`
            : '';
        return ['Pay the ValueSkins fee to start the deal', `${U} is confirmed.${later}`];
      }
      return [
        'Pay the ValueSkins fee to start the deal',
        `${U} is confirmed. After the fee, you pay them ${advance} by UPI before work starts.`,
      ];
    case 'upi':
      return notReceived
        ? [
            'Check the payment, then record it again',
            `Pay ${U} ${amt} by UPI from your own app. Then record the UPI reference below.`,
          ]
        : [
            `Pay ${U} ${amt} by UPI`,
            `${fin ? 'The final 70%, now that you approved the content.' : 'The 30% advance, before work starts.'} Pay from your own UPI app, then record the UPI reference below.`,
          ];
    case 'waitConfirm':
      return [
        'Waiting for the creator to confirm.',
        `We emailed ${U} to check their UPI app. If they do not confirm within 12 hours, we remind them.`,
      ];
    case 'waitShare':
      return changes
        ? [
            `Waiting for ${U} to share a new version`,
            'You asked for changes. We email you when the new link is shared.',
          ]
        : [
            `Waiting for ${U} to share the content`,
            late
              ? 'It is late. We remind both of you each day at 11:59 pm until it is shared.'
              : 'We email you as soon as they share a link.',
          ];
    case 'review':
      return [
        'Review the content',
        `${U} shared a Google Drive link. Approve it, or say what should change.`,
      ];
    case 'waitPick':
      return [`Waiting for ${BU} to pick a creator`, 'We email you when they decide.'];
    case 'waitFee':
      if (barter) {
        return [
          `Waiting for ${BU} to pay the ValueSkins fee`,
          money > 0
            ? `Your ${formatInr(money)} comes by UPI after they approve your content.`
            : 'This barter deal has no money. We email you as it moves on.',
        ];
      }
      return [
        `Waiting for ${BU} to pay the ValueSkins fee`,
        `Then they pay your ${advance} advance by UPI. You share content once you confirm it arrived.`,
      ];
    case 'waitPay':
      return notReceived
        ? [
            `Waiting for ${BU} to record the payment again`,
            `You told them the ${amt} did not arrive. They check, pay if needed, and record it again. We email you.`,
          ]
        : [
            `Waiting for ${BU} to pay your ${fin ? `final ${amt}` : `advance of ${amt}`}`,
            'They pay you by UPI and record it here. We email you to check your UPI app.',
          ];
    case 'confirmPay':
      return [
        'Check your UPI app',
        fin ? 'The final 70% for the approved content.' : 'The 30% advance, before you start work.',
      ];
    case 'share':
      return changes
        ? [
            'Share a new link',
            `${BU} asked for changes. Share the new version as a new link. The earlier links stay on record.`,
          ]
        : [
            'Share your content',
            late
              ? `It was due ${due}, but you can still share it now. ${BU} has been told it is late.`
              : `Upload your content to Google Drive and share the link here. ${BU} reviews it.`,
          ];
    case 'waitReview':
      return [
        `Waiting for ${BU} to review your content`,
        'They approve it or ask for changes. We email you either way.',
      ];
    case 'address':
      return [
        'Add your shipping address',
        `${BU} needs it to send the products. Only they see it on this deal.`,
      ];
    case 'waitAddress':
      return [
        "Waiting for the creator's address",
        `The address shows here when ${U} adds it. Then you send the products.`,
      ];
    case 'ship':
      return [
        'Send the products',
        'Send what the brief lists to this address, then record the courier and tracking ID.',
      ];
    case 'waitShip':
      return [
        `Waiting for ${BU} to send the products`,
        'We email you when they record the shipment.',
      ];
    case 'received':
      return [
        'Confirm the products arrived',
        'Check the parcel against the brief, then tell us if it is all there.',
      ];
    case 'waitReceived':
      return [
        `Waiting for ${U} to confirm the products`,
        'Their content date starts on the day they confirm.',
      ];
    case 'completed':
      return ['This deal is complete', completedText(deal)];
    case 'cancelled':
      return deal.cancelledByRole === 'ADMIN'
        ? [
            'Cancelled by ValueSkins',
            deal.commissionPaidAt
              ? 'Cancelled after a dispute. The fee had already been paid.'
              : 'Cancelled by ValueSkins.',
          ]
        : [
            `Cancelled by ${BU}`,
            deal.commissionPaidAt
              ? 'The fee had already been paid.'
              : 'Cancelled before the fee was paid.',
          ];
    default:
      return ['', ''];
  }
}

function completedText(deal: DealDetail): string {
  if (!isBarter(deal)) return 'Both UPI payments are confirmed. Every document is ready.';
  const paid = (deal.creatorAmountPaise ?? 0) > 0 ? 'The UPI payment is confirmed.' : null;
  const back = deal.returns?.some((r) => r.status === 'RETURNED') ? 'The products are back.' : null;
  const done = [paid, back].filter(Boolean).join(' ') || 'Nothing else is owed.';
  return `${done} Every document is ready.`;
}

/** The approved barter deal: the money, the products coming back, or both, in any order. */
function approvedTexts(deal: DealDetail, viewer: Viewer, turn: DealTurn): [string, string] {
  const U = deal.creator ? at(deal.creator.username) : 'the creator';
  const BU = at(deal.brand.username);
  const amt = formatInr(deal.creatorAmountPaise ?? 0);
  const brand = viewer === 'brand';
  const notReceived = lastNotReceived(deal) !== null;
  switch (turn.nextStep) {
    case 'PAY_FINAL':
      if (brand) {
        return notReceived
          ? [
              'Check the payment, then record it again',
              `Pay ${U} ${amt} by UPI from your own app. Then record the UPI reference below.`,
            ]
          : [
              'Pay the creator',
              `You approved the content. Pay ${U} ${amt} by UPI from your own app, then record the UPI reference below.`,
            ];
      }
      return [
        `Waiting for ${BU} to pay you ${amt}`,
        'They pay you by UPI and record it here. We email you to check your UPI app.',
      ];
    case 'CONFIRM_PAYMENT':
      return brand
        ? ['Waiting for the creator to confirm.', `We emailed ${U} to check their UPI app.`]
        : ['Confirm payment received', `Check your UPI app for ${amt} for the approved content.`];
    case 'RECORD_RETURN':
      return brand
        ? [
            `Waiting for ${U} to return the products`,
            'Book the pickup. They enter the tracking ID.',
          ]
        : ['Send the products back', `Enter the tracking ID once the courier has picked them up.`];
    case 'CONFIRM_RETURN':
      return brand
        ? ['Check the returned products', 'Confirm when they reach you, or say what is wrong.']
        : [`Waiting for ${BU} to confirm the return`, 'We email you if they do not get them.'];
    default:
      return ['The content is approved', 'Nothing else is waiting for you.'];
  }
}

function ApprovedBody({
  deal,
  viewer,
  title: panelTitle,
}: {
  deal: DealDetail;
  viewer: Viewer;
  title: string;
}) {
  const brand = viewer === 'brand';
  const money = (deal.creatorAmountPaise ?? 0) > 0;
  const goesBack = mustReturnProducts({
    kind: deal.kind ?? 'PAID',
    productDisposition: deal.productDisposition ?? null,
  });
  // A block is named only when there are two, and not when the panel's title already says it.
  const heading = (text: string) =>
    money && goesBack && text !== panelTitle ? <h3 className="t-h3">{text}</h3> : null;

  let payment: React.ReactNode = null;
  if (money) {
    const title = heading(brand ? 'Pay the creator' : 'Confirm payment received');
    const pay = actionOf(deal, 'PAY_FINAL');
    if (!brand) {
      payment = (
        <div className="np-body">
          {title}
          {moneyConfirmed(deal) ? <p className="t-small">You confirmed the payment.</p> : null}
          <ConfirmReceivedPanel deal={deal} />
        </div>
      );
    } else if (moneyConfirmed(deal)) {
      payment = (
        <div className="np-body">
          {title}
          <p className="t-small">The creator confirmed the payment.</p>
          {pay ? (
            <div>
              <Button variant="secondary" disabledReason={reasonOf(pay)}>
                Record another payment
              </Button>
            </div>
          ) : null}
        </div>
      );
    } else if (pendingRecord(deal)) {
      payment = (
        <div className="np-body">
          {title}
          <div className="card overflow-hidden">
            <PaymentRecordRow deal={deal} />
          </div>
        </div>
      );
    } else {
      payment = (
        <>
          {title ? <div className="np-body">{title}</div> : null}
          <UpiPayPanel deal={deal} />
        </>
      );
    }
  }

  return (
    <>
      {payment}
      {goesBack ? (
        <div className={cx('np-body', money && 'border-t border-border pt-5')}>
          {heading(brand ? 'Products coming back' : 'Return the products')}
          {brand ? <ConfirmReturnPanel deal={deal} /> : <RecordReturnPanel deal={deal} />}
        </div>
      ) : null}
    </>
  );
}

function CompletedBody({ deal, viewer }: { deal: DealDetail; viewer: Viewer }) {
  const U = deal.creator ? at(deal.creator.username) : 'the creator';
  const brand = viewer === 'brand';
  const adv = deal.directPayments.find((r) => r.stage === 'ADVANCE' && r.status === 'CONFIRMED');
  const fin = deal.directPayments.find((r) => r.stage === 'FINAL' && r.status === 'CONFIRMED');
  // A barter deal has no advance and one payment, which may be nothing.
  const barter = isBarter(deal);
  const money = (deal.creatorAmountPaise ?? 0) > 0;
  return (
    <>
      <div className="breakdown max-w-[600px]">
        {brand && deal.commissionTotalPaise !== null ? (
          <div className="bd-row">
            <p className="t-small">ValueSkins fee, through Razorpay</p>
            <p className="money money-s">{formatInr(deal.commissionTotalPaise)}</p>
          </div>
        ) : null}
        {!barter && deal.advancePaise !== null ? (
          <div className="bd-row">
            <p className="t-small">Advance, 30%, by UPI</p>
            <p>
              <Money paise={deal.advancePaise} size="s" creator="advance" />
            </p>
            {adv?.confirmedAt ? (
              <p className="t-small c-ink-2">
                Confirmed by {U} on {formatFullDayTime(adv.confirmedAt)}
              </p>
            ) : null}
          </div>
        ) : null}
        {deal.finalPaise !== null && (!barter || money) ? (
          <div className="bd-row">
            <p className="t-small">{barter ? 'To the creator, by UPI' : 'Final, 70%, by UPI'}</p>
            <p>
              <Money paise={deal.finalPaise} size="s" creator="final" />
            </p>
            {fin?.confirmedAt ? (
              <p className="t-small c-ink-2">
                Confirmed by {U} on {formatFullDayTime(fin.confirmedAt)}
              </p>
            ) : null}
          </div>
        ) : null}
        {barter && !money ? (
          <div className="bd-row">
            <p className="t-small">{NO_MONEY_TEXT}</p>
          </div>
        ) : null}
        <div className={cx('bd-row bd-total', barter && !money && !brand && 'hidden')}>
          <p className="t-body font-semibold">{brand ? 'Total paid' : 'You received'}</p>
          <p>
            {brand ? (
              <Money paise={deal.budgetPaise ?? 0} size="m" className="font-semibold" />
            ) : (
              <Money
                paise={deal.creatorAmountPaise ?? 0}
                size="m"
                creator="total"
                className="font-semibold"
              />
            )}
          </p>
        </div>
      </div>
      {deal.documents.some((d) => d.kind === 'adp') ? (
        <div className="flex flex-wrap items-center gap-3">
          <DocumentLink dealId={deal.id} kind="adp" className="btn btn-primary">
            Download deal record
          </DocumentLink>
          <p className="t-small c-ink-2">
            One PDF with the brief, every payment, every link and feedback, and the full history.
          </p>
        </div>
      ) : null}
    </>
  );
}

function CancelledBody({ deal }: { deal: DealDetail }) {
  return (
    <>
      <div className="breakdown max-w-[640px]">
        <div className="bd-row">
          <p className="t-small">Cancelled by</p>
          <p className="t-small font-medium">
            {deal.cancelledByRole === 'ADMIN' ? 'ValueSkins' : at(deal.brand.username)}
          </p>
        </div>
        {deal.cancelledAt ? (
          <div className="bd-row">
            <p className="t-small">When</p>
            <p className="t-small font-medium">{formatFullDayTime(deal.cancelledAt)}</p>
          </div>
        ) : null}
        <div className="bd-row">
          <p className="t-small">ValueSkins fee</p>
          <p className="t-small font-medium">
            {deal.commissionPaidAt && deal.commissionTotalPaise !== null
              ? `The ValueSkins fee of ${formatInr(deal.commissionTotalPaise)} was kept.`
              : 'No fee was charged.'}
          </p>
        </div>
      </div>
      {deal.cancellationReason ? (
        <div className="flex flex-col gap-1.5">
          <p className="t-small c-ink-2">Reason</p>
          <div className="quote">{deal.cancellationReason}</div>
        </div>
      ) : null}
    </>
  );
}

/** The one thing this person can do now, or what they are waiting for. */
export function NextStep({
  deal,
  viewer,
  onDispute,
}: {
  deal: DealDetail;
  viewer: Viewer;
  onDispute: () => void;
}) {
  const key = panelFor(deal, viewer);
  if (key === 'none') return null;
  const side = viewer === 'brand' ? 'brand' : 'creator';
  const owed = key === 'approved' ? turnOf(deal, side) : null;
  const [title, text] = owed ? approvedTexts(deal, viewer, owed) : texts(deal, key);
  const turn = owed ? owed.actor === side.toUpperCase() : YOUR_TURN.includes(key);
  const badge: [string, BadgeKind] = turn
    ? ['Your turn', 'wait']
    : key === 'completed'
      ? ['Done', 'done']
      : key === 'cancelled'
        ? ['Cancelled', 'cancelled']
        : ['Waiting', 'draft'];

  let body: React.ReactNode = null;
  let selfWrapped = false;
  switch (key) {
    case 'apply':
      body = <ApplyPanel deal={deal} />;
      break;
    case 'applicants':
      body = <ApplicantsPanel deal={deal} />;
      break;
    case 'payFee':
      body = <FeePanel deal={deal} />;
      break;
    case 'upi':
      body = <UpiPayPanel deal={deal} />;
      selfWrapped = true;
      break;
    case 'waitConfirm':
      body = (
        <div className="card overflow-hidden">
          <PaymentRecordRow deal={deal} />
        </div>
      );
      break;
    case 'waitPay':
    case 'confirmPay':
      body = <ConfirmReceivedPanel deal={deal} />;
      break;
    case 'share':
      body = <ShareContentPanel deal={deal} onDispute={onDispute} />;
      break;
    case 'waitShare':
      body = (
        <>
          {deal.contentUploadDeadline ? (
            <p className="t-small flex flex-wrap items-center gap-2">
              Content due {longDate(deal.contentUploadDeadline)}, 11:59 pm IST{' '}
              <DeadlineBadge date={deal.contentUploadDeadline} />
            </p>
          ) : null}
          {deal.status === 'REVISION_REQUESTED' && deal.feedback ? (
            <div className="flex flex-col gap-1.5">
              <p className="t-small c-ink-2">What you asked for</p>
              <div className="quote">{deal.feedback}</div>
            </div>
          ) : null}
        </>
      );
      break;
    case 'review':
      body = <ReviewPanel deal={deal} />;
      break;
    case 'waitReview':
      body = <LatestLink deal={deal} mine />;
      break;
    case 'address':
    case 'waitShip':
      body = (
        <>
          <ShipmentProblem deal={deal} />
          <AddressPanel deal={deal} />
        </>
      );
      break;
    case 'received':
      body = (
        <>
          <ProductsReceivedPanel deal={deal} />
          <AddressPanel deal={deal} />
        </>
      );
      break;
    case 'waitAddress':
    case 'ship':
    case 'waitReceived':
      body = <ShipPanel deal={deal} />;
      break;
    case 'approved':
      body = <ApprovedBody deal={deal} viewer={viewer} title={title} />;
      selfWrapped = true;
      break;
    case 'completed':
      body = <CompletedBody deal={deal} viewer={viewer} />;
      break;
    case 'cancelled':
      body = <CancelledBody deal={deal} />;
      break;
    default:
      body = null;
  }

  return (
    <section className={cx('np', !turn && 'is-wait')} aria-labelledby="np-title">
      <div className="np-head">
        <p className="np-kicker">
          <Badge kind={badge[1]}>{badge[0]}</Badge>
        </p>
        <h2 id="np-title" className="t-h2">
          <CreatorAmounts text={title} deal={deal} />
        </h2>
        <p className="t-body c-ink-2 max-w-[72ch]">
          <CreatorAmounts text={text} deal={deal} />
        </p>
      </div>
      {selfWrapped ? body : body ? <div className="np-body">{body}</div> : <div className="pb-6" />}
    </section>
  );
}

/** What the creator reported about the last parcel, while the brand sends it again. */
function ShipmentProblem({ deal }: { deal: DealDetail }) {
  const latest = deal.shipments?.at(-1);
  if (latest?.status !== 'NOT_RECEIVED') return null;
  return <div className="quote">You told the brand: {latest.disputeReason}</div>;
}

/** The brand's view while its recorded payment waits for the creator. */
function PaymentRecordRow({ deal }: { deal: DealDetail }) {
  const record = pendingRecord(deal)!;
  const action = actionOf(deal, deal.status === 'APPROVED' ? 'PAY_FINAL' : 'PAY_ADVANCE');
  return (
    <>
      <PaymentRecord record={record} viewer="brand" barter={isBarter(deal)} />
      {action ? (
        <div className="border-t border-border px-6 py-4">
          <Button variant="secondary" disabledReason={reasonOf(action)}>
            Record another payment
          </Button>
        </div>
      ) : null}
    </>
  );
}
