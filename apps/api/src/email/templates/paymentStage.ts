import type { DirectPaymentStage } from '@valueskins/shared';

/**
 * What emails 17 to 20 call a payment. A barter deal has one payment and no advance, so it is only
 * "payment" there (docs/BARTER_PLAN.md section 1).
 */
export function paymentWords(data: { stage: DirectPaymentStage; barter: boolean }) {
  const stage = data.stage === 'ADVANCE' ? 'advance' : 'final';
  return {
    /** "advance payment", "final payment" or "payment". */
    payment: data.barter ? 'payment' : `${stage} payment`,
    /** "advance", "final" or "payment", where the sentence names the amount: "the final of". */
    amountName: data.barter ? 'payment' : stage,
    article: !data.barter && data.stage === 'ADVANCE' ? 'an' : 'a',
  };
}
