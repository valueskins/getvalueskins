import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { barterTermsBlock } from './barterTerms.js';
import { escapeHtml, renderHtml } from './layout.js';

/** #3: You were selected (SPEC 8) - sent to the creator when the brand confirms them. */
export function youWereSelectedTemplate(
  data: EmailTemplateDataMap['YOU_WERE_SELECTED'],
): EmailContent {
  const subject = `You were selected: ${data.dealTitle}`;
  const barter = barterTermsBlock(data.barter);
  const text =
    `${data.brandName} selected you for the deal "${data.dealTitle}" (${data.dealShortId}).` +
    barter.text;
  const html = renderHtml(
    `<p>${escapeHtml(data.brandName)} selected you for the deal "${escapeHtml(data.dealTitle)}" (${escapeHtml(data.dealShortId)}).</p>` +
      barter.html,
  );
  return { subject, text, html };
}
