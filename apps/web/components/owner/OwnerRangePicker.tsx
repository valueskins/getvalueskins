'use client';

import { OWNER_RANGE_PRESETS, isOwnerCalendarDate, type OwnerDateRange } from '@valueskins/shared';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { formatDate } from '@/lib/format';
import { OWNER_RANGE_LABELS, ownerRangeHref, type OwnerRangeChoice } from './ownerRange';

/** "1 Oct 2026 to 9 Oct 2026", from India Standard Time calendar dates. */
export function rangeText(range: OwnerDateRange | null): string {
  if (!range) return 'All time';
  const day = (date: string) => formatDate(`${date}T12:00:00+05:30`);
  return range.from === range.to ? day(range.from) : `${day(range.from)} to ${day(range.to)}`;
}

/**
 * The date range at the top of /owner (SPEC 12a). Every choice goes into the page URL, so a
 * refresh keeps it. Custom asks for a start and an end date, both included.
 */
export function OwnerRangePicker({ choice }: { choice: OwnerRangeChoice }) {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname() ?? '/owner';
  const [customOpen, setCustomOpen] = useState(choice.preset === 'custom');
  const [from, setFrom] = useState(choice.preset === 'custom' ? (choice.range?.from ?? '') : '');
  const [to, setTo] = useState(choice.preset === 'custom' ? (choice.range?.to ?? '') : '');
  const [error, setError] = useState<string | null>(null);
  const selected = customOpen ? 'custom' : choice.preset;

  function apply(event: FormEvent) {
    event.preventDefault();
    if (!isOwnerCalendarDate(from) || !isOwnerCalendarDate(to)) {
      setError('Choose a start date and an end date.');
      return;
    }
    if (from > to) {
      setError('The start date must be on or before the end date.');
      return;
    }
    setError(null);
    router.replace(ownerRangeHref('custom', { from, to }, params, pathname));
  }

  return (
    <div className="owner-range">
      <div className="owner-pills" role="group" aria-label="Date range">
        {OWNER_RANGE_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            className="owner-pill"
            aria-pressed={selected === preset}
            onClick={() => {
              setError(null);
              if (preset === 'custom') {
                setCustomOpen(true);
                return;
              }
              setCustomOpen(false);
              router.replace(ownerRangeHref(preset, undefined, params, pathname));
            }}
          >
            {OWNER_RANGE_LABELS[preset]}
          </button>
        ))}
      </div>
      {customOpen ? (
        <form className="owner-custom" onSubmit={apply} noValidate>
          <Field id="owner-from" label="From">
            <Input
              id="owner-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
          <Field id="owner-to" label="To" error={error} announce>
            <Input
              id="owner-to"
              type="date"
              value={to}
              invalid={Boolean(error)}
              aria-describedby={error ? 'owner-to-error' : undefined}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
          <Button type="submit" size="sm" className="owner-apply">
            Apply
          </Button>
        </form>
      ) : null}
    </div>
  );
}
