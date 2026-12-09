'use client';

import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { OwnerKindControl } from './OwnerKindFilter';
import { OwnerRangePicker } from './OwnerRangePicker';
import { ownerComparisonText, readOwnerKind, readOwnerRange } from './ownerRange';

/**
 * One tab of the owner dashboard (docs/DESIGN.md section 5.13): the sticky top bar with the tab
 * title, the date range picker, the deal type filter and the comparison text, then the tab's
 * content. The range and the deal type are read from the page URL, which every tab shares.
 */
export function OwnerTab({
  title,
  children,
}: {
  title: string;
  children: (range: ReturnType<typeof readOwnerRange>['range']) => ReactNode;
}) {
  const params = useSearchParams();
  const choice = readOwnerRange(params, new Date());
  const kind = readOwnerKind(params);
  return (
    <>
      <div className="owner-topbar">
        <h1 className="owner-topbar-title">{title}</h1>
        <OwnerRangePicker
          key={`${choice.preset}:${choice.range?.from ?? ''}:${choice.range?.to ?? ''}`}
          choice={choice}
        />
        <OwnerKindControl />
        <p className="owner-range-text">{ownerComparisonText(choice, kind)}</p>
      </div>
      <div className="owner-tab-body">{children(choice.range)}</div>
    </>
  );
}
