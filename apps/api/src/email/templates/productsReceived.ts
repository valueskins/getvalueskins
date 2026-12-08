import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #25: sent to the brand when the creator confirms the products arrived (SPEC 8). */
export function productsReceivedTemplate(
  data: EmailTemplateDataMap['PRODUCTS_RECEIVED'],
): EmailContent {
  const subject = `Products received: ${data.dealTitle}`;
  const message = `The creator has received the products. The content is due by ${data.contentDueBy}.`;
  const text = `${message} Deal: "${data.dealTitle}" (${data.dealShortId}).`;
  const html = renderHtml(
    `<p>${escapeHtml(message)}</p>` +
      `<p>Deal: "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)})</p>`,
  );
  return { subject, text, html };
}
