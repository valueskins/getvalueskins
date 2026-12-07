import { describe, expect, it } from 'vitest';
import { barterOutstanding } from './barterOutstanding.js';

describe('barterOutstanding (docs/BARTER_PLAN.md section 6)', () => {
  const bools = [false, true];

  it.each(
    bools.flatMap((hasMoney) =>
      bools.flatMap((moneyConfirmed) =>
        bools.flatMap((mustReturn) =>
          bools.map((returnConfirmed) => ({
            hasMoney,
            moneyConfirmed,
            mustReturn,
            returnConfirmed,
          })),
        ),
      ),
    ),
  )('%o', (input) => {
    const owed = barterOutstanding(input);
    expect(owed.includes('PAYMENT')).toBe(input.hasMoney && !input.moneyConfirmed);
    expect(owed.includes('RETURN')).toBe(input.mustReturn && !input.returnConfirmed);
  });

  it('owes nothing with no money and nothing to return', () => {
    expect(
      barterOutstanding({
        hasMoney: false,
        moneyConfirmed: false,
        mustReturn: false,
        returnConfirmed: false,
      }),
    ).toEqual([]);
  });
});
