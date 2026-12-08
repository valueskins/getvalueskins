import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #24: sent to the creator when the brand records a shipment (SPEC 8). Never carries the address. */
export function productsShippedTemplate(
  data: EmailTemplateDataMap['PRODUCTS_SHIPPED'],
): EmailContent {
  const subject = `Your products are on the way: ${data.dealTitle}`;
  const ask = 'Confirm on the deal page when they arrive, or say if they do not.';
  const text = `Your products are on the way for "${data.dealTitle}" (${data.dealShortId}). Courier: ${data.courierName}. Tracking ID: ${data.trackingId}. ${ask}`;
  const html = renderHtml(
    `<p>Your products are on the way for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}).</p>` +
      `<p>Courier: ${escapeHtml(data.courierName)}</p>` +
      `<p>Tracking ID: ${escapeHtml(data.trackingId)}</p>` +
      `<p>${ask}</p>`,
  );
  return { subject, text, html };
}
