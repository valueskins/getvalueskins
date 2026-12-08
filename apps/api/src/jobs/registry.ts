import { cleanupJob } from './cleanup.js';
import { confirmPaymentReminderJob } from './confirmPaymentReminder.js';
import { contentOverdueJob } from './contentOverdue.js';
import { feeReminderJob } from './feeReminder.js';
import { instagramRefreshJob } from './instagramRefresh.js';
import { paymentDueReminderJob } from './paymentDueReminder.js';
import { returnConfirmReminderJob } from './returnConfirmReminder.js';
import { returnDueReminderJob } from './returnDueReminder.js';
import { reviewReminderJob } from './reviewReminder.js';
import { shippingAddressReminderJob } from './shippingAddressReminder.js';
import { shippingAddressSweepJob } from './shippingAddressSweep.js';
import { shippingOverdueReminderJob } from './shippingOverdueReminder.js';
import { webhookSweeperJob } from './webhookSweeper.js';
import type { JobDefinition } from './types.js';

/** Every scheduled job (SPEC 14), in the order of the day. */
export const JOBS: readonly JobDefinition[] = [
  // Every 10 minutes, all day (the rest are daily or every 6 hours).
  webhookSweeperJob,
  instagramRefreshJob,
  cleanupJob,
  shippingAddressSweepJob,
  feeReminderJob,
  shippingAddressReminderJob,
  shippingOverdueReminderJob,
  returnDueReminderJob,
  returnConfirmReminderJob,
  paymentDueReminderJob,
  reviewReminderJob,
  confirmPaymentReminderJob,
  contentOverdueJob,
];

export const JOB_TIMEZONE = 'Asia/Kolkata';

export function findJob(name: string): JobDefinition | undefined {
  return JOBS.find((job) => job.name === name);
}
