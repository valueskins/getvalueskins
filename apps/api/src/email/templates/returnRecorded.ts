import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #28: sent to the brand when the creator sends the products back (SPEC 8). */
export function returnRecordedTemplate(
  data: EmailTemplateDataMap['RETURN_RECORDED'],
): EmailContent {
  const subject = `Products sent back: ${data.dealTitle}`;
  const ask = 'Confirm on the deal page when they arrive, or say if they do not.';
  const text = `The creator has sent the products back for "${data.dealTitle}" (${data.dealShortId}). Courier: ${data.courierName}. Tracking ID: ${data.trackingId}. ${ask}`;
  const html = renderHtml(
    `<p>The creator has sent the products back for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}).</p>` +
      `<p>Courier: ${escapeHtml(data.courierName)}</p>` +
      `<p>Tracking ID: ${escapeHtml(data.trackingId)}</p>` +
      `<p>${ask}</p>`,
  );
  return { subject, text, html };
}
