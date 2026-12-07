import { sweepShippingAddresses } from '../shipping/jobs.js';
import type { JobCounts, JobDefinition } from './types.js';

/** Daily at 08:45 IST: deletes any shipping address that should already be gone (SPEC 14). */
export const shippingAddressSweepJob: JobDefinition = {
  name: 'shipping-address-sweep',
  schedule: '45 8 * * *',
  description: 'Deletes shipping addresses of ended deals and deleted accounts',
  async run(ctx): Promise<JobCounts> {
    return { cleared: await sweepShippingAddresses(ctx.now()) };
  },
};
