import {
  addCalendarDays,
  computeBarterBreakdown,
  computeBreakdown,
  DEAL_STATUSES,
  rupeesToPaise,
  todayIST,
  type ActorRole,
  type DealStatus,
} from '@valueskins/shared';
import { v7 as uuidv7 } from 'uuid';
import { issueInvoice, issuePaymentRecord } from '../../invoices/issueInvoice.js';
import type { CompanyDetails } from '../../invoices/snapshot.js';
import { encryptAddressField } from '../../shipping/encryption.js';
import type { db as Database } from '../client.js';
import {
  applications,
  contentUploads,
  deals,
  dealEvents,
  dealProducts,
  dealReturns,
  dealShipments,
  dealShippingAddresses,
  directPayments,
  payments,
} from '../schema/index.js';

interface TransitionStep {
  from: DealStatus;
  to: DealStatus;
  actorRole: ActorRole;
}

const TO_OPEN: TransitionStep[] = [{ from: 'DRAFT', to: 'OPEN', actorRole: 'BRAND' }];
const TO_CONFIRMED: TransitionStep[] = [
  ...TO_OPEN,
  { from: 'OPEN', to: 'CONFIRMED', actorRole: 'BRAND' },
];
const TO_COMMISSION_PAID: TransitionStep[] = [
  ...TO_CONFIRMED,
  { from: 'CONFIRMED', to: 'COMMISSION_PAID', actorRole: 'SYSTEM' },
];
const TO_ADVANCE_PAID: TransitionStep[] = [
  ...TO_COMMISSION_PAID,
  { from: 'COMMISSION_PAID', to: 'ADVANCE_PAID', actorRole: 'CREATOR' },
];
const TO_CONTENT_UPLOADED: TransitionStep[] = [
  ...TO_ADVANCE_PAID,
  { from: 'ADVANCE_PAID', to: 'CONTENT_UPLOADED', actorRole: 'CREATOR' },
];
const TO_REVISION_REQUESTED: TransitionStep[] = [
  ...TO_CONTENT_UPLOADED,
  { from: 'CONTENT_UPLOADED', to: 'REVISION_REQUESTED', actorRole: 'BRAND' },
];
const TO_APPROVED: TransitionStep[] = [
  ...TO_CONTENT_UPLOADED,
  { from: 'CONTENT_UPLOADED', to: 'APPROVED', actorRole: 'BRAND' },
];
const TO_COMPLETED: TransitionStep[] = [
  ...TO_APPROVED,
  { from: 'APPROVED', to: 'COMPLETED', actorRole: 'CREATOR' },
];
const TO_CANCELLED: TransitionStep[] = [
  ...TO_CONFIRMED,
  { from: 'CONFIRMED', to: 'CANCELLED', actorRole: 'BRAND' },
];

/** The matrix seeds paid deals, which never reach PRODUCT_RECEIVED. */
type SeedStatus = Exclude<DealStatus, 'PRODUCT_RECEIVED'>;

/** The shortest valid path (per DEAL_TRANSITIONS) from DRAFT to each checkpoint status. */
const PATH_BY_STATUS: Record<SeedStatus, TransitionStep[]> = {
  DRAFT: [],
  OPEN: TO_OPEN,
  CONFIRMED: TO_CONFIRMED,
  COMMISSION_PAID: TO_COMMISSION_PAID,
  ADVANCE_PAID: TO_ADVANCE_PAID,
  CONTENT_UPLOADED: TO_CONTENT_UPLOADED,
  REVISION_REQUESTED: TO_REVISION_REQUESTED,
  APPROVED: TO_APPROVED,
  COMPLETED: TO_COMPLETED,
  CANCELLED: TO_CANCELLED,
};

function includesEdge(path: TransitionStep[], from: DealStatus, to: DealStatus): boolean {
  return path.some((step) => step.from === from && step.to === to);
}

export interface DealCheckpointInput {
  status: SeedStatus;
  index: number;
  brandId: string;
  confirmedCreatorId: string;
  applicantCreatorId: string;
  budgetRupees: number;
  applicationDeadline: string;
  contentUploadDeadline: string;
  dealDeadline: string;
  /** Seller details frozen into the seeded invoices. */
  company: CompanyDetails;
  /** The confirmed creator's seeded UPI ID, snapshotted on each direct payment. */
  confirmedCreatorVpa: string;
}

/**
 * Inserts one deal frozen at `status`, plus the deal_events, applications,
 * payments, direct payments, and content_uploads rows a real transitionDeal() flow
 * would have produced getting it there.
 */
export async function insertDealAtCheckpoint(
  db: typeof Database,
  input: DealCheckpointInput,
): Promise<void> {
  const path = PATH_BY_STATUS[input.status];
  const dealId = uuidv7();
  const shortId = `SEED${String(input.index).padStart(4, '0')}`;
  const now = new Date();

  const isPublished = includesEdge(path, 'DRAFT', 'OPEN');
  const isConfirmed = includesEdge(path, 'OPEN', 'CONFIRMED');
  const isCommissionPaid = includesEdge(path, 'CONFIRMED', 'COMMISSION_PAID');
  const isAdvancePaid = includesEdge(path, 'COMMISSION_PAID', 'ADVANCE_PAID');
  const isContentUploaded = includesEdge(path, 'ADVANCE_PAID', 'CONTENT_UPLOADED');
  const isRevisionRequested = includesEdge(path, 'CONTENT_UPLOADED', 'REVISION_REQUESTED');
  const isApproved = includesEdge(path, 'CONTENT_UPLOADED', 'APPROVED');
  const isCompleted = includesEdge(path, 'APPROVED', 'COMPLETED');
  const isCancelled = includesEdge(path, 'CONFIRMED', 'CANCELLED');

  const breakdown = isPublished ? computeBreakdown(rupeesToPaise(input.budgetRupees)) : null;

  const [dealRow] = await db
    .insert(deals)
    .values({
      id: dealId,
      shortId,
      brandId: input.brandId,
      creatorId: isConfirmed ? input.confirmedCreatorId : null,
      title: `Seed deal - ${input.status}`,
      description: `Seed fixture frozen at status ${input.status}.`,
      budgetPaise: breakdown?.budgetPaise ?? null,
      commissionBasePaise: breakdown?.commissionBasePaise ?? null,
      commissionGstPaise: breakdown?.commissionGstPaise ?? null,
      commissionTotalPaise: breakdown?.commissionTotalPaise ?? null,
      creatorAmountPaise: breakdown?.creatorAmountPaise ?? null,
      advancePaise: breakdown?.advancePaise ?? null,
      finalPaise: breakdown?.finalPaise ?? null,
      applicationDeadline: input.applicationDeadline,
      contentUploadDeadline: input.contentUploadDeadline,
      dealDeadline: input.dealDeadline,
      status: input.status,
      contentLink: isContentUploaded ? 'https://drive.google.com/file/d/seed-content/view' : null,
      contentUploadedAt: isContentUploaded ? now : null,
      uploadCount: isContentUploaded ? 1 : 0,
      feedback: isRevisionRequested ? 'Please reshoot the intro scene.' : null,
      revisionCount: isRevisionRequested ? 1 : 0,
      publishedAt: isPublished ? now : null,
      guideAcceptedAt: isPublished ? now : null,
      confirmedAt: isConfirmed ? now : null,
      commissionPaidAt: isCommissionPaid ? now : null,
      advancePaidAt: isAdvancePaid ? now : null,
      approvedAt: isApproved ? now : null,
      completedAt: isCompleted ? now : null,
      cancelledAt: isCancelled ? now : null,
      cancelledById: isCancelled ? input.brandId : null,
      cancelledByRole: isCancelled ? 'BRAND' : null,
      cancellationReason: isCancelled ? 'Brand no longer needs this deliverable.' : null,
    })
    .returning();
  if (!dealRow) throw new Error('failed to insert the seed deal');

  for (const step of path) {
    const actorId =
      step.actorRole === 'BRAND'
        ? input.brandId
        : step.actorRole === 'CREATOR'
          ? input.confirmedCreatorId
          : null;
    const actorType = step.actorRole === 'SYSTEM' ? 'SYSTEM' : 'USER';

    await db.insert(dealEvents).values({
      dealId,
      fromStatus: step.from,
      toStatus: step.to,
      actorId,
      actorType,
      note: null,
    });
  }

  if (isPublished && !isConfirmed) {
    // The deal is OPEN but not yet confirmed: seed a single pending applicant.
    await db.insert(applications).values({
      dealId,
      creatorId: input.applicantCreatorId,
      status: 'APPLIED',
    });
  } else if (isConfirmed) {
    await db.insert(applications).values({
      dealId,
      creatorId: input.confirmedCreatorId,
      status: 'CONFIRMED',
    });
  }

  if (isContentUploaded) {
    await db.insert(contentUploads).values({
      dealId,
      link: 'https://drive.google.com/file/d/seed-content/view',
      uploadedAt: now,
    });
  }

  /** Razorpay's fee and the tax on it, invented for the demo data (about 2% plus 18%). */
  const seedFees = (amountPaise: number, percent: number) => {
    const fee = Math.round((amountPaise * percent) / 100);
    return { razorpayFeePaise: fee, razorpayTaxPaise: Math.round(fee * 0.18) };
  };

  if (breakdown && isCommissionPaid) {
    const [commissionPayment] = await db
      .insert(payments)
      .values({
        dealId,
        type: 'COMMISSION',
        amountPaise: breakdown.commissionTotalPaise,
        razorpayOrderId: `order_seed_${input.index}_commission`,
        razorpayPaymentId: `pay_seed_${input.index}_commission`,
        status: 'CAPTURED',
        capturedAt: now,
        ...seedFees(breakdown.commissionTotalPaise, 2),
      })
      .returning();
    if (commissionPayment) {
      await issueInvoice(db, {
        deal: dealRow,
        payment: { ...commissionPayment, razorpayPaymentId: `pay_seed_${input.index}_commission` },
        now,
        company: input.company,
      });
    }
  }

  /** The activity entry a recorded or refused payment leaves, as the API writes it (ids only). */
  const seedPaymentEvent = async (
    kind: 'PAYMENT_RECORDED' | 'PAYMENT_NOT_RECEIVED',
    stage: 'ADVANCE' | 'FINAL',
    directPaymentId: string,
    actorId: string,
    note: string | null = null,
  ) => {
    const status: DealStatus = stage === 'ADVANCE' ? 'COMMISSION_PAID' : 'APPROVED';
    await db.insert(dealEvents).values({
      dealId,
      fromStatus: status,
      toStatus: status,
      actorId,
      actorType: 'USER',
      note,
      metadata: { kind, directPaymentId, stage },
    });
  };

  /** A direct UPI payment the brand recorded and the creator confirmed, with its payment record. */
  const seedDirectPayment = async (stage: 'ADVANCE' | 'FINAL', amountPaise: number) => {
    const key = stage.toLowerCase();
    const [record] = await db
      .insert(directPayments)
      .values({
        dealId,
        stage,
        amountPaise,
        reference: `SEEDUTR${input.index}${key}`,
        paidToVpa: input.confirmedCreatorVpa,
        recordedBy: input.brandId,
        recordedAt: now,
        confirmedBy: input.confirmedCreatorId,
        confirmedAt: now,
      })
      .returning();
    if (!record) return;
    await seedPaymentEvent('PAYMENT_RECORDED', stage, record.id, input.brandId);
    await issuePaymentRecord(db, {
      deal: dealRow,
      directPayment: { ...record, recordedAt: now },
      now,
      company: input.company,
    });
  };

  // One disputed attempt before the confirmed one, so the report shows a record that did not arrive.
  if (breakdown && input.status === 'ADVANCE_PAID') {
    const [refused] = await db
      .insert(directPayments)
      .values({
        dealId,
        stage: 'ADVANCE',
        amountPaise: breakdown.advancePaise,
        reference: `SEEDUTR${input.index}first`,
        paidToVpa: input.confirmedCreatorVpa,
        recordedBy: input.brandId,
        recordedAt: now,
        disputedAt: now,
        disputeReason: 'Seed data: the first payment did not arrive',
      })
      .returning();
    if (refused) {
      await seedPaymentEvent('PAYMENT_RECORDED', 'ADVANCE', refused.id, input.brandId);
      await seedPaymentEvent(
        'PAYMENT_NOT_RECEIVED',
        'ADVANCE',
        refused.id,
        input.confirmedCreatorId,
        'Seed data: the first payment did not arrive',
      );
    }
  }
  if (breakdown && isAdvancePaid) await seedDirectPayment('ADVANCE', breakdown.advancePaise);
  if (breakdown && isCompleted) await seedDirectPayment('FINAL', breakdown.finalPaise);
}

/** A draft and an open deal of each barter kind (docs/BARTER_PLAN.md section 2). */
export async function insertBarterSeedDeals(
  db: typeof Database,
  input: {
    firstIndex: number;
    brandId: string;
    applicationDeadline: string;
    contentUploadDeadline: string;
    dealDeadline: string;
  },
): Promise<void> {
  const now = new Date();
  let index = input.firstIndex;

  for (const kind of ['BARTER_LOCATION', 'BARTER_PRODUCTS'] as const) {
    for (const status of ['DRAFT', 'OPEN'] as const) {
      const isOpen = status === 'OPEN';
      const shipped = kind === 'BARTER_PRODUCTS';
      // The location deal carries money and the products deal carries none.
      const moneyPaise = shipped ? 0 : rupeesToPaise(1_000);
      const breakdown = isOpen ? computeBarterBreakdown(moneyPaise) : null;
      const dealId = uuidv7();

      await db.insert(deals).values({
        id: dealId,
        shortId: `SEED${String(index++).padStart(4, '0')}`,
        brandId: input.brandId,
        kind,
        title: `Seed ${shipped ? 'products' : 'location'} barter deal - ${status}`,
        description: `Seed fixture: a barter deal frozen at status ${status}.`,
        budgetPaise: breakdown?.budgetPaise ?? null,
        commissionBasePaise: breakdown?.commissionBasePaise ?? null,
        commissionGstPaise: breakdown?.commissionGstPaise ?? null,
        commissionTotalPaise: breakdown?.commissionTotalPaise ?? null,
        creatorAmountPaise: breakdown?.creatorAmountPaise ?? (moneyPaise || null),
        advancePaise: breakdown?.advancePaise ?? null,
        finalPaise: breakdown?.finalPaise ?? null,
        applicationDeadline: input.applicationDeadline,
        contentUploadDeadline: shipped ? null : input.contentUploadDeadline,
        dealDeadline: shipped ? null : input.dealDeadline,
        productValuePaise: shipped ? rupeesToPaise(1_500) : null,
        productDisposition: shipped ? 'KEEP' : null,
        courierPartner: shipped ? 'Delhivery' : null,
        shipWithinDays: shipped ? 5 : null,
        contentDueDays: shipped ? 14 : null,
        status,
        publishedAt: isOpen ? now : null,
        guideAcceptedAt: isOpen ? now : null,
      });
      if (shipped) {
        await db.insert(dealProducts).values([
          { dealId, position: 0, name: 'Face wash', quantity: 1 },
          { dealId, position: 1, name: 'Moisturiser', quantity: 2 },
        ]);
      }
      if (isOpen) {
        await db.insert(dealEvents).values({
          dealId,
          fromStatus: 'DRAFT',
          toStatus: 'OPEN',
          actorId: input.brandId,
          actorType: 'USER',
          note: null,
        });
      }
    }
  }
}

/** The steps after the shipment on a returning deal, and the return that waits for the brand. */
async function insertSeedReturn(
  db: typeof Database,
  dealId: string,
  input: { index: number; creatorId: string; brandId: string },
  now: Date,
): Promise<void> {
  const steps = [
    { from: 'COMMISSION_PAID', to: 'PRODUCT_RECEIVED', actorId: input.creatorId },
    { from: 'PRODUCT_RECEIVED', to: 'CONTENT_UPLOADED', actorId: input.creatorId },
    { from: 'CONTENT_UPLOADED', to: 'APPROVED', actorId: input.brandId },
  ] as const;
  for (const step of steps) {
    await db.insert(dealEvents).values({
      dealId,
      fromStatus: step.from,
      toStatus: step.to,
      actorId: step.actorId,
      actorType: 'USER',
      note: null,
    });
  }
  const [productReturn] = await db
    .insert(dealReturns)
    .values({
      dealId,
      courierName: 'Delhivery',
      trackingId: `SEED-BACK-${input.index}`,
      recordedBy: input.creatorId,
      recordedAt: now,
    })
    .returning();
  if (!productReturn) throw new Error('failed to insert the seed return');
  await db.insert(dealEvents).values({
    dealId,
    fromStatus: 'APPROVED',
    toStatus: 'APPROVED',
    actorId: input.creatorId,
    actorType: 'USER',
    note: null,
    metadata: { kind: 'RETURN_RECORDED', returnId: productReturn.id },
  });
}

/**
 * A products deal with a made-up shipping address, so the address views have data. `SHIPPED` has the
 * fee paid and a shipment on its way; `RETURNING` is approved and its products are on the way back.
 * It needs the encryption key, so it is skipped without one.
 */
export async function insertSeedAddressDeal(
  db: typeof Database,
  input: {
    index: number;
    brandId: string;
    creatorId: string;
    applicationDeadline: string;
    company: CompanyDetails;
    key: Buffer;
    stage: 'SHIPPED' | 'RETURNING';
  },
): Promise<void> {
  const now = new Date();
  const returning = input.stage === 'RETURNING';
  const breakdown = computeBarterBreakdown(0);
  const [deal] = await db
    .insert(deals)
    .values({
      shortId: `SEED${String(input.index).padStart(4, '0')}`,
      brandId: input.brandId,
      creatorId: input.creatorId,
      kind: 'BARTER_PRODUCTS',
      title: `Seed products barter deal - ${returning ? 'APPROVED' : 'COMMISSION_PAID'}`,
      description: 'Seed fixture: a products deal with a shipping address.',
      ...breakdown,
      applicationDeadline: input.applicationDeadline,
      productValuePaise: rupeesToPaise(1_500),
      productDisposition: returning ? 'RETURN' : 'KEEP',
      courierPartner: 'Delhivery',
      shipWithinDays: 5,
      shipByDate: addCalendarDays(todayIST(now), 5),
      contentDueDays: 14,
      status: returning ? 'APPROVED' : 'COMMISSION_PAID',
      publishedAt: now,
      guideAcceptedAt: now,
      confirmedAt: now,
      commissionPaidAt: now,
      ...(returning
        ? {
            productReceivedAt: now,
            contentUploadDeadline: addCalendarDays(todayIST(now), 14),
            contentLink: 'https://drive.google.com/file/d/seed-return/view',
            contentUploadedAt: now,
            uploadCount: 1,
            approvedAt: now,
          }
        : {}),
    })
    .returning();
  if (!deal) throw new Error('failed to insert the seed address deal');

  await db
    .insert(dealProducts)
    .values({ dealId: deal.id, position: 0, name: 'Face wash', quantity: 1 });
  await db
    .insert(applications)
    .values({ dealId: deal.id, creatorId: input.creatorId, status: 'CONFIRMED' });
  for (const step of TO_COMMISSION_PAID) {
    await db.insert(dealEvents).values({
      dealId: deal.id,
      fromStatus: step.from,
      toStatus: step.to,
      actorId: step.actorRole === 'BRAND' ? input.brandId : null,
      actorType: step.actorRole === 'SYSTEM' ? 'SYSTEM' : 'USER',
      note: null,
    });
  }

  const razorpayPaymentId = `pay_seed_${input.index}_commission`;
  const [payment] = await db
    .insert(payments)
    .values({
      dealId: deal.id,
      type: 'COMMISSION',
      amountPaise: breakdown.commissionTotalPaise,
      razorpayOrderId: `order_seed_${input.index}_commission`,
      razorpayPaymentId,
      status: 'CAPTURED',
      capturedAt: now,
    })
    .returning();
  if (payment) {
    await issueInvoice(db, {
      deal,
      payment: { ...payment, razorpayPaymentId },
      now,
      company: input.company,
    });
  }

  const encrypt = (value: string) => encryptAddressField(value, input.key);
  // The brand has sent the products; a returning deal's creator has received them.
  const [shipment] = await db
    .insert(dealShipments)
    .values({
      dealId: deal.id,
      courierName: 'Delhivery',
      trackingId: `SEED-${input.index}`,
      recordedBy: input.brandId,
      recordedAt: now,
      ...(returning ? { receivedAt: now, receivedBy: input.creatorId } : {}),
    })
    .returning();
  if (!shipment) throw new Error('failed to insert the seed shipment');
  await db.insert(dealEvents).values({
    dealId: deal.id,
    fromStatus: 'COMMISSION_PAID',
    toStatus: 'COMMISSION_PAID',
    actorId: input.brandId,
    actorType: 'USER',
    note: null,
    metadata: { kind: 'SHIPMENT_RECORDED', shipmentId: shipment.id },
  });
  if (returning) await insertSeedReturn(db, deal.id, input, now);

  await db.insert(dealShippingAddresses).values({
    dealId: deal.id,
    recipientNameEncrypted: encrypt('Seed Recipient'),
    addressLine1Encrypted: encrypt('1 Example Street'),
    addressLine2Encrypted: null,
    pinCodeEncrypted: encrypt('560001'),
    mobileEncrypted: encrypt('9000000000'),
    city: 'Bengaluru',
    state: 'Karnataka',
    consentAt: now,
    enteredAt: now,
  });
}

export const SEED_DEAL_STATUSES: readonly SeedStatus[] = DEAL_STATUSES.filter(
  (status): status is SeedStatus => status !== 'PRODUCT_RECEIVED',
);
