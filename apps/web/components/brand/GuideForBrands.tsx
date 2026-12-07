'use client';

import { GUIDE_FOR_BRANDS, GUIDE_TICK_LABEL, SUPPORT_EMAIL_PLACEHOLDER } from '@valueskins/shared';
import { Fragment } from 'react';
import { Section } from '@/components/deal/Section';
import { SupportEmail } from '@/components/shell/SupportEmail';
import { Checkbox } from '@/components/ui/Field';

/** The guide's text never holds an address: the placeholder becomes the one from GET /config. */
function Paragraph({ text }: { text: string }) {
  return (
    <p className="t-small c-ink-2">
      {text.split(SUPPORT_EMAIL_PLACEHOLDER).map((part, i) => (
        <Fragment key={i}>
          {i > 0 ? <SupportEmail /> : null}
          {part}
        </Fragment>
      ))}
    </p>
  );
}

/** The Guide for brands inside every deal form, open at first, then the tick Publish needs. */
export function GuideForBrands({
  ticked,
  onTick,
}: {
  ticked: boolean;
  onTick: (ticked: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Section title={GUIDE_FOR_BRANDS.title} fold="always" defaultOpen>
        <div className="flex flex-col gap-4 px-4 pb-5 pt-2 md:px-6">
          {GUIDE_FOR_BRANDS.sections.map((section) => (
            <div key={section.letter} className="flex flex-col gap-1.5">
              <h3 className="t-small m-0 font-semibold">
                {section.letter}. {section.heading}
              </h3>
              {section.paragraphs.map((text) => (
                <Paragraph key={text} text={text} />
              ))}
            </div>
          ))}
        </div>
      </Section>
      <Checkbox
        id="f-guide"
        label={GUIDE_TICK_LABEL}
        checked={ticked}
        onChange={(e) => onTick(e.target.checked)}
      />
    </div>
  );
}
