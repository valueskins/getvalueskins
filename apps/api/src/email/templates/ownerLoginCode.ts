import type { EmailContent, EmailTemplateDataMap } from '../types.js';
import { renderHtml } from './layout.js';

/** SPEC 12a: the one-time code for the owner page. Plain on purpose. */
export function ownerLoginCodeTemplate(
  data: EmailTemplateDataMap['OWNER_LOGIN_CODE'],
): EmailContent {
  const subject = 'Your ValueSkins owner login code';
  const text =
    `Your ValueSkins owner login code is ${data.code}.\n\n` +
    `It is valid for ${data.expiresInMinutes} minutes.\n\n` +
    'If you did not ask for this, ignore this email.';
  const html = renderHtml(
    '<p>Your ValueSkins owner login code is:</p>' +
      `<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${data.code}</p>` +
      `<p>It is valid for ${data.expiresInMinutes} minutes.</p>` +
      '<p>If you did not ask for this, ignore this email.</p>',
  );
  return { subject, text, html };
}
