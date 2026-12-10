/**
 * The change against the previous period (docs/DESIGN.md section 5.13): an arrow and a signed
 * percentage ("↑ +12%", "↓ -8%"), so colour is never the only sign of the direction. `--hm-ok` when
 * good, `--hm-accent-ink` when bad, and "No earlier data" with nothing to compare. A screen reader
 * hears "Up 12%" or "Down 8%" from hidden text: a plain span cannot carry a label.
 */
export function changePercent(current: number, previous: number | null | undefined): number | null {
  if (previous === null || previous === undefined || previous === 0) return null;
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function percentText(value: number): string {
  return `${Number(Math.abs(value).toFixed(1))}%`;
}

export function Change({
  current,
  previous,
  lowerIsBetter = false,
}: {
  current: number;
  previous: number | null | undefined;
  /** True for numbers where a fall is good, such as failures. */
  lowerIsBetter?: boolean;
}) {
  const pct = changePercent(current, previous);
  if (pct === null) return <span className="owner-change owner-change-none">No earlier data</span>;
  const rounded = Number(pct.toFixed(1));
  if (rounded === 0) return <span className="owner-change owner-change-none">No change</span>;
  const up = rounded > 0;
  const good = up !== lowerIsBetter;
  return (
    <span className={`owner-change ${good ? 'owner-change-good' : 'owner-change-bad'}`}>
      <span aria-hidden="true">
        {up ? '↑ +' : '↓ -'}
        {percentText(rounded)}
      </span>
      <span className="sr-only">{`${up ? 'Up' : 'Down'} ${percentText(rounded)}`}</span>
    </span>
  );
}
