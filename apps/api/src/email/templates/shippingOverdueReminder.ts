import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #27: sent to the brand daily while the products are past their ship-by date (SPEC 8). */
export function shippingOverdueReminderTemplate(
  data: EmailTemplateDataMap['SHIPPING_OVERDUE_REMINDER'],
): EmailContent {
  const subject = `Ship the products: ${data.dealTitle}`;
  const ask = 'Send the products, then record the courier and tracking ID on the deal page.';
  const text = `The products for "${data.dealTitle}" (${data.dealShortId}) were due to be shipped by ${data.shipBy}. ${ask}`;
  const html = renderHtml(
    `<p>The products for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}) were due to be shipped by ${escapeHtml(data.shipBy)}.</p>` +
      `<p>${ask}</p>`,
  );
  return { subject, text, html };
}
