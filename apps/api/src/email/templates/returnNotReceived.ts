import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #30: sent to both parties when the brand says the products did not come back as agreed (SPEC 8). */
export function returnNotReceivedTemplate(
  data: EmailTemplateDataMap['RETURN_NOT_RECEIVED'],
): EmailContent {
  const subject = `Return not received: ${data.dealTitle}`;
  const next = 'The deal has not moved. The creator can send the products again and record it.';
  const text = `The brand says the products for "${data.dealTitle}" (${data.dealShortId}) did not come back as agreed. Courier: ${data.courierName}. Tracking ID: ${data.trackingId}. Reason: ${data.reason}. ${next}`;
  const html = renderHtml(
    `<p>The brand says the products for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}) did not come back as agreed.</p>` +
      `<p>Courier: ${escapeHtml(data.courierName)}</p>` +
      `<p>Tracking ID: ${escapeHtml(data.trackingId)}</p>` +
      `<p>Reason: ${escapeHtml(data.reason)}</p>` +
      `<p>${next}</p>`,
  );
  return { subject, text, html };
}
