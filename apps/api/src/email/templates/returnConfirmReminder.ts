import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #32: sent to the brand daily while a recorded return has waited over 3 days (SPEC 8). */
export function returnConfirmReminderTemplate(
  data: EmailTemplateDataMap['RETURN_CONFIRM_REMINDER'],
): EmailContent {
  const subject = `Confirm the return: ${data.dealTitle}`;
  const ask = 'Confirm on the deal page that the products came back, or say if they did not.';
  const text = `The creator recorded a return for "${data.dealTitle}" (${data.dealShortId}) with ${data.courierName}, tracking ID ${data.trackingId}. ${ask}`;
  const html = renderHtml(
    `<p>The creator recorded a return for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}) with ${escapeHtml(data.courierName)}, tracking ID ${escapeHtml(data.trackingId)}.</p>` +
      `<p>${ask}</p>`,
  );
  return { subject, text, html };
}
