/**
 * Short numbers for the owner dashboard (docs/DESIGN.md section 5.13). These only format an
 * amount that already came from the API in paise; no money is worked out here.
 */

const UNITS = [
  { size: 1_00_00_000, suffix: 'Cr' },
  { size: 1_00_000, suffix: 'L' },
  { size: 1_000, suffix: 'K' },
] as const;

function trimmed(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** Integer paise as ₹2K, ₹1.2L or ₹1.5Cr. Under ₹1,000 it is whole rupees. */
export function formatMoneyShort(paise: number): string {
  if (!Number.isFinite(paise)) return '';
  const sign = paise < 0 ? '-' : '';
  const rupees = Math.abs(paise) / 100;
  for (const [index, { size, suffix }] of UNITS.entries()) {
    if (rupees < size) continue;
    let value = rupees / size;
    // 99.96 K rounds to 100 K, which is written 1 L, and so on up the units.
    const larger = UNITS[index - 1];
    if (larger && Math.round(value * 10) / 10 >= larger.size / size) {
      value = rupees / larger.size;
      return `${sign}₹${trimmed(value)}${larger.suffix}`;
    }
    const text = suffix === 'Cr' ? Math.round(value * 10) / 10 : trimmed(value);
    return `${sign}₹${Number(text).toLocaleString('en-IN')}${suffix}`;
  }
  const whole = Math.round(rupees);
  if (whole >= 1000) return `${sign}₹1K`;
  return `${sign}₹${whole}`;
}

/** Hours as "5 h" under 48 hours, and as "3.5 days" from there on. */
export function formatDuration(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours) || hours < 0) {
    return 'Not known';
  }
  if (hours < 1) return 'Under 1 h';
  const whole = Math.round(hours);
  if (whole < 48) return `${whole} h`;
  return `${(hours / 24).toFixed(1)} days`;
}
