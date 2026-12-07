import { PAYMENT_RECORD_DISCLAIMER, formatInr } from '@valueskins/shared';
import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #9: Final payment done (SPEC 8) - sent to both parties when the creator confirms the money
 * arrived. The final payment record is attached by the caller via send()'s attachments option. */
export function finalPaymentDoneTemplate(
  data: EmailTemplateDataMap['FINAL_PAYMENT_DONE'],
): EmailContent {
  const amount = formatInr(data.finalPaise);
  // A barter deal has one payment, so it is not the "final" one.
  const name = data.barter ? 'payment' : 'final payment';
  const subject = `${data.barter ? 'Payment' : 'Final payment'} confirmed: ${data.dealTitle}`;
  const text = `The creator confirmed the ${name} of ${amount} for "${data.dealTitle}" (${data.dealShortId}). ${PAYMENT_RECORD_DISCLAIMER} The ${name} record is attached.`;
  const html = renderHtml(
    `<p>The creator confirmed the ${name} of ${amount} for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}).</p>` +
      `<p>${PAYMENT_RECORD_DISCLAIMER}</p>` +
      `<p>The ${name} record is attached.</p>`,
  );
  return { subject, text, html };
}
