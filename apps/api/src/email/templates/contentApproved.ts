import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { escapeHtml, renderHtml } from './layout.js';

const BARTER_NEXT = {
  COMPLETE: 'The deal is complete.',
  PAYMENT_DUE: 'Waiting for the payment.',
  RETURN_DUE: 'Send the products back to the brand.',
  PAYMENT_AND_RETURN_DUE: 'Waiting for the payment. Send the products back to the brand.',
} as const;

/** #8: Content approved (SPEC 8) - sent to the creator. */
export function contentApprovedTemplate(
  data: EmailTemplateDataMap['CONTENT_APPROVED'],
): EmailContent {
  const next = data.barter ? BARTER_NEXT[data.barter] : 'Waiting for final payment.';
  const subject = `Content approved: ${data.dealTitle}`;
  const text = `Your content for "${data.dealTitle}" (${data.dealShortId}) was approved. ${next}`;
  const html = renderHtml(
    `<p>Your content for "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}) was approved. ${next}</p>`,
  );
  return { subject, text, html };
}
