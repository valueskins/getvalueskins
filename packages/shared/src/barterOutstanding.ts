/** What is still owed on an approved barter deal (docs/BARTER_PLAN.md section 6). */
export type BarterOwed = 'PAYMENT' | 'RETURN';

export interface BarterOutstandingInput {
  /** The deal has money for the creator. */
  hasMoney: boolean;
  /** The creator confirmed the money arrived. */
  moneyConfirmed: boolean;
  /** The products must come back to the brand. */
  mustReturn: boolean;
  /** The brand confirmed the products came back. */
  returnConfirmed: boolean;
}

/** Empty means the deal is complete. The things can be finished in any order. */
export function barterOutstanding(input: BarterOutstandingInput): BarterOwed[] {
  const owed: BarterOwed[] = [];
  if (input.hasMoney && !input.moneyConfirmed) owed.push('PAYMENT');
  if (input.mustReturn && !input.returnConfirmed) owed.push('RETURN');
  return owed;
}
