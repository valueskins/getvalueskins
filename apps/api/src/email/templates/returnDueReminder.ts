import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #31: sent to the creator daily while a return is due and none is recorded (SPEC 8). */
export function returnDueReminderTemplate(
  data: EmailTemplateDataMap['RETURN_DUE_REMINDER'],
): EmailContent {
  const subject = `Send the products back: ${data.dealTitle}`;
  const ask =
    'Hand the products to the courier the brand books, then record the courier and tracking ID on the deal page.';
  const text = `The products for "${data.dealTitle}" (${data.dealShortId}) are due back to the brand. ${ask}`;
  const html = renderHtml(
    `<p>The products for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}) are due back to the brand.</p>` +
      `<p>${ask}</p>`,
  );
  return { subject, text, html };
}
