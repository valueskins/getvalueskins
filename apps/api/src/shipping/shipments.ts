import type { Tx } from '../deals/stateMachine.js';

/**
 * Whether the brand has recorded a shipment, after which the address cannot be replaced. Shipments are
 * not built yet (SPEC 9a), so there is none.
 */
export const hasShipment: (tx: Tx, dealId: string) => Promise<boolean> = () =>
  Promise.resolve(false);
