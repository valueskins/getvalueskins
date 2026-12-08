import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #29: sent to the creator when the brand confirms the products came back (SPEC 8). */
export function returnConfirmedTemplate(
  data: EmailTemplateDataMap['RETURN_CONFIRMED'],
): EmailContent {
  const subject = `Return confirmed: ${data.dealTitle}`;
  const next = data.completes
    ? 'The deal is complete.'
    : 'The deal completes when you confirm the payment arrived.';
  const message = `The brand has confirmed the products came back. ${next}`;
  const text = `${message} Deal: "${data.dealTitle}" (${data.dealShortId}).`;
  const html = renderHtml(
    `<p>${message}</p>` +
      `<p>Deal: "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)})</p>`,
  );
  return { subject, text, html };
}
