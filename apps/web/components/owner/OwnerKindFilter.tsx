'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { readOwnerKind, ownerKindHref, OWNER_KIND_CHOICES } from './ownerRange';
import { Select } from '@/components/ui/Field';
import type { OwnerKindFilter } from '@valueskins/shared';

/**
 * The deal type in the top bar (SPEC 12a): All, Normal, At a location or Products shipped. It is
 * kept in the page URL (`?kind=`) with the range, so every tab shares it. A row of pills from 640
 * pixels, and a select on a phone; both are always in the page and the style sheet shows one.
 */
export function OwnerKindControl() {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = (usePathname() ?? '/owner').replace(/^(\/owner\/deals)\/.*$/, '$1');
  const kind = readOwnerKind(params);
  const choose = (next: OwnerKindFilter) => router.replace(ownerKindHref(next, params, pathname));
  return (
    <div className="owner-kind">
      <div className="owner-pills owner-kind-pills" role="group" aria-label="Deal type">
        {OWNER_KIND_CHOICES.map((choice) => (
          <button
            key={choice.value}
            type="button"
            className="owner-pill"
            aria-pressed={kind === choice.value}
            onClick={() => choose(choice.value)}
          >
            {choice.label}
          </button>
        ))}
      </div>
      <div className="owner-kind-select">
        <label className="sr-only" htmlFor="owner-kind-select">
          Deal type
        </label>
        <Select
          id="owner-kind-select"
          value={kind}
          onChange={(e) => choose(e.target.value as OwnerKindFilter)}
        >
          {OWNER_KIND_CHOICES.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
