import type { DealStatus } from './dealStateMachine.js';

/**
 * The words the owner page shows for each deal status (SPEC 12a). One copy, so a CSV file and the
 * screen always say the same. Users never see a raw status.
 */
export const DEAL_STATUS_LABEL: Record<DealStatus, string> = {
  DRAFT: 'Draft',
  OPEN: 'Open',
  CONFIRMED: 'Confirmed',
  COMMISSION_PAID: 'Fee paid',
  ADVANCE_PAID: 'Advance confirmed',
  PRODUCT_RECEIVED: 'Products received',
  CONTENT_UPLOADED: 'Content shared',
  REVISION_REQUESTED: 'Changes requested',
  APPROVED: 'Approved',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

/** The line shown for each invoice or payment record on a deal. */
export const OWNER_INVOICE_LABEL: Record<string, string> = {
  COMMISSION_TAX_INVOICE: 'Tax invoice',
  ADVANCE_PAYMENT_RECORD: 'Advance record',
  FINAL_PAYMENT_RECORD: 'Final record',
};

export const OWNER_GENDER_LABEL: Record<string, string> = {
  MALE: 'Male',
  FEMALE: 'Female',
  OTHER: 'Other',
  PREFER_NOT_TO_SAY: 'Prefer not to say',
};

/** An Instagram account type, in words. Anything else is shown as it is. */
export const OWNER_ACCOUNT_TYPE_LABEL: Record<string, string> = {
  MEDIA_CREATOR: 'Creator',
  BUSINESS: 'Business',
};
