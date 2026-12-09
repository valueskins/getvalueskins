import { describe, expect, it } from 'vitest';
import { directPaymentConfirmReminderTemplate } from '../../src/email/templates/directPaymentConfirmReminder.js';
import { directPaymentDueReminderTemplate } from '../../src/email/templates/directPaymentDueReminder.js';
import { directPaymentNotReceivedTemplate } from '../../src/email/templates/directPaymentNotReceived.js';
import { directPaymentRecordedTemplate } from '../../src/email/templates/directPaymentRecorded.js';

const base = {
  dealShortId: 'T0000001',
  dealTitle: 'Dinner for a reel',
  amountPaise: 500_00,
  reference: '123456789012',
  reason: 'Nothing arrived',
};

const render = (stage: 'ADVANCE' | 'FINAL', barter: boolean) =>
  [
    directPaymentRecordedTemplate,
    directPaymentNotReceivedTemplate,
    directPaymentDueReminderTemplate,
    directPaymentConfirmReminderTemplate,
  ].map((template) => {
    const { subject, text, html } = template({ ...base, stage, barter });
    return `${subject}\n${text}\n${html}`;
  });

describe('emails 17 to 20', () => {
  it('say only "payment" on a barter deal, which has no advance or final', () => {
    for (const email of render('FINAL', true)) {
      expect(email).not.toMatch(/\b(advance|final)\b/i);
      expect(email).toMatch(/payment/i);
    }
  });

  it('name the stage on a paid deal', () => {
    for (const email of render('FINAL', false)) expect(email).toMatch(/\bfinal\b/);
    for (const email of render('ADVANCE', false)) expect(email).toMatch(/\badvance\b/);
    expect(render('ADVANCE', false)[3]).toContain('an advance payment of');
  });
});
