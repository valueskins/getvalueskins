'use client';

import { ownerCsvFilename, type OwnerCsvSection, type OwnerDateRange } from '@valueskins/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiBlob } from '@/lib/api/client';
import { errorText } from '@/lib/api/errors';
import { useOwnerSessionExpiry } from './OwnerFrame';

/** Hands a file to the browser: a link to the bytes, clicked once and then forgotten. */
function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Download CSV (SPEC 12a): the table above it, for the range and filters on screen, as a file named
 * `valueskins-<section>-<from>-<to>.csv`. The API builds the file behind the owner guard. A failure
 * is said next to the button, and an expired session sends the owner back to the login page.
 */
export function OwnerDownloadButton({
  section,
  label,
  range,
  filters = {},
}: {
  section: OwnerCsvSection;
  /** What the button downloads, in words, for people who hear only its name. */
  label: string;
  range: OwnerDateRange | null;
  /** The filters in use; an empty value is left out of the request. */
  filters?: Record<string, string>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useOwnerSessionExpiry(error);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const search = new URLSearchParams();
      if (range) {
        search.set('from', range.from);
        search.set('to', range.to);
      }
      for (const [key, value] of Object.entries(filters)) if (value) search.set(key, value);
      const qs = search.toString();
      const blob = await apiBlob(`/owner/export/${section}${qs ? `?${qs}` : ''}`);
      saveFile(blob, ownerCsvFilename(section, range));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="owner-download">
      <Button
        variant="secondary"
        size="sm"
        loading={busy}
        aria-label={`Download CSV: ${label}`}
        onClick={() => void download()}
      >
        Download CSV
      </Button>
      {busy ? (
        <span className="hm-small" role="status">
          Preparing the file
        </span>
      ) : null}
      {error ? (
        <p className="field-error" role="alert">
          {errorText(error)}
        </p>
      ) : null}
    </div>
  );
}
