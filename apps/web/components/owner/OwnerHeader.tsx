import type { ReactNode } from 'react';
import { Wordmark } from '@/components/shell/Wordmark';

/** The home page's top bar, cut down for the owner page: the wordmark and, once logged in, Log out. */
export function OwnerHeader({ action }: { action?: ReactNode }) {
  return (
    <header className="hm-nav" data-raised>
      <a href="#main" className="hm-skip">
        Skip to content
      </a>
      <div className="hm-nav-in">
        <span className="hm-nav-mark">
          <Wordmark />
        </span>
        {action ? <div className="hm-nav-end ml-auto">{action}</div> : null}
      </div>
    </header>
  );
}
