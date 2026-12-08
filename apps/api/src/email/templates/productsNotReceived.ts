import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #26: sent to both parties when the creator says the products did not arrive as agreed (SPEC 8). */
export function productsNotReceivedTemplate(
  data: EmailTemplateDataMap['PRODUCTS_NOT_RECEIVED'],
): EmailContent {
  const subject = `Products not received: ${data.dealTitle}`;
  const next = 'The deal has not moved. The brand can send the products again and record it.';
  const text = `The creator says the products for "${data.dealTitle}" (${data.dealShortId}) did not arrive as agreed. Courier: ${data.courierName}. Tracking ID: ${data.trackingId}. Reason: ${data.reason}. ${next}`;
  const html = renderHtml(
    `<p>The creator says the products for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}) did not arrive as agreed.</p>` +
      `<p>Courier: ${escapeHtml(data.courierName)}</p>` +
      `<p>Tracking ID: ${escapeHtml(data.trackingId)}</p>` +
      `<p>Reason: ${escapeHtml(data.reason)}</p>` +
      `<p>${next}</p>`,
  );
  return { subject, text, html };
}
