'use client';

import { useId, useState } from 'react';

/**
 * The information button next to a label. Its definition opens as a small tooltip on hover or
 * focus and closes on Escape or when the pointer or focus leaves (docs/DESIGN.md 5.13).
 */
export function InfoTip({ label, children }: { label: string; children: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span
      className="owner-infotip"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="owner-infotip-button"
        aria-label={`About ${label}`}
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
      >
        <span aria-hidden="true">i</span>
      </button>
      {open ? (
        <span role="tooltip" id={id} className="owner-infotip-bubble">
          {children}
        </span>
      ) : null}
    </span>
  );
}
