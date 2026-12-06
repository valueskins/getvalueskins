import { paiseToDecimalString } from '@valueskins/shared';

/**
 * A number in a CSV file (SPEC 12a): an amount in rupees or a count, written as a spreadsheet reads
 * it. It is never quoted or prefixed, so a negative amount stays a number.
 */
export class CsvNumber {
  constructor(readonly text: string) {}
}

export type CsvCell = string | null | CsvNumber;

/**
 * An amount of paise as rupees with two decimals, no symbol and no grouping, so a spreadsheet can
 * add the column up. It may be negative (the net to ValueSkins). Null stays an empty cell.
 */
export function csvMoney(paise: number | null): CsvCell {
  if (paise === null) return null;
  const text = paiseToDecimalString(Math.abs(paise));
  return new CsvNumber(paise < 0 ? `-${text}` : text);
}

/** A whole number such as a count or an age. Null stays an empty cell. */
export function csvCount(value: number | null): CsvCell {
  if (value === null) return null;
  if (!Number.isSafeInteger(value)) throw new RangeError('csvCount: not a safe integer');
  return new CsvNumber(String(value));
}

/** A spreadsheet may run a cell that starts with one of these as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * One cell: text that could be read as a formula gets a leading apostrophe, and text with a comma,
 * a quote or a line break is quoted with its quotes doubled (RFC 4180).
 */
export function csvCell(cell: CsvCell): string {
  if (cell === null) return '';
  if (cell instanceof CsvNumber) return cell.text;
  const safe = FORMULA_START.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A UTF-8 byte order mark first, so Excel reads names that are not English; rows end in a carriage return and a new line. */
const BYTE_ORDER_MARK = '﻿';

export function toCsv(headers: readonly string[], rows: readonly CsvCell[][]): string {
  const lines = [headers.map((h) => csvCell(h)), ...rows.map((r) => r.map(csvCell))];
  return BYTE_ORDER_MARK + lines.map((cells) => cells.join(',')).join('\r\n') + '\r\n';
}
