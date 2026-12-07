import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #22: sent to the creator daily while a products deal has no shipping address (SPEC 8). */
export function shippingAddressReminderTemplate(
  data: EmailTemplateDataMap['SHIPPING_ADDRESS_REMINDER'],
): EmailContent {
  const subject = `Add your shipping address: ${data.dealTitle}`;
  const ask = 'Add your shipping address on the deal page so the brand can send the products.';
  const text = `The brand has paid the ValueSkins fee for "${data.dealTitle}" (${data.dealShortId}). ${ask}`;
  const html = renderHtml(
    `<p>The brand has paid the ValueSkins fee for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}).</p>` +
      `<p>${ask}</p>`,
  );
  return { subject, text, html };
}
