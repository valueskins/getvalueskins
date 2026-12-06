'use client';

import { useEffect, useRef, type ReactNode } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * The details drawer (docs/DESIGN.md section 5.13): from the right, 480 pixels wide, full screen on
 * a phone. Focus moves in when it opens, stays inside while it is open, and goes back to what had
 * it before when Escape or the close button closes it.
 */
export function DetailsDrawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    return () => {
      const target = opener.current;
      if (target && target.isConnected) target.focus();
    };
  }, []);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close.current();
      return;
    }
    if (event.key !== 'Tab' || !panel.current) return;
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="owner-drawer-layer" onKeyDown={onKeyDown}>
      <div className="owner-drawer-backdrop" onClick={() => close.current()} aria-hidden="true" />
      <div
        ref={panel}
        className="owner-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="owner-drawer-head">
          <h2 className="owner-drawer-title">{title}</h2>
          <button type="button" className="owner-drawer-close" onClick={() => close.current()}>
            Close
          </button>
        </div>
        <div className="owner-drawer-body">{children}</div>
      </div>
    </div>
  );
}
