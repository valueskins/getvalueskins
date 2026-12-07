import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #23: sent to the brand when the creator first gives a shipping address (SPEC 8). */
export function shippingAddressAddedTemplate(
  data: EmailTemplateDataMap['SHIPPING_ADDRESS_ADDED'],
): EmailContent {
  const subject = `Shipping address added: ${data.dealTitle}`;
  const message = `The creator has added a shipping address. Ship the products by ${data.shipBy}.`;
  const text = `${message} Deal: "${data.dealTitle}" (${data.dealShortId}).`;
  const html = renderHtml(
    `<p>${escapeHtml(message)}</p>` +
      `<p>Deal: "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)})</p>`,
  );
  return { subject, text, html };
}
