import { describe, expect, it } from 'vitest';
import { csvCell, csvCount, csvMoney, toCsv } from '../../src/owner/csv.js';

describe('csvCell', () => {
  it('leaves plain text as it is and writes null as an empty cell', () => {
    expect(csvCell('Kurta reel')).toBe('Kurta reel');
    expect(csvCell(null)).toBe('');
    expect(csvCell('')).toBe('');
  });

  it('quotes a cell with a comma, a quote or a line break, doubling the quotes', () => {
    expect(csvCell('Hello, world')).toBe('"Hello, world"');
    expect(csvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(csvCell('line one\nline two')).toBe('"line one\nline two"');
    expect(csvCell('line one\r\nline two')).toBe('"line one\r\nline two"');
  });

  it('puts an apostrophe before text a spreadsheet could run as a formula', () => {
    for (const start of ['=', '+', '-', '@', '\t', '\r']) {
      const cell = csvCell(`${start}SUM(A1:A9)`);
      expect(cell.replace(/^"/, '').startsWith(`'${start}`)).toBe(true);
    }
    expect(csvCell('=HYPERLINK("http://example.test","click")')).toBe(
      `"'=HYPERLINK(""http://example.test"",""click"")"`,
    );
    expect(csvCell('+91 98765 43210')).toBe("'+91 98765 43210");
    expect(csvCell('@brand')).toBe("'@brand");
  });

  it('does not touch text that only has those characters inside', () => {
    expect(csvCell('a=b')).toBe('a=b');
    expect(csvCell('user@example.test')).toBe('user@example.test');
    expect(csvCell('x-ray')).toBe('x-ray');
  });
});

describe('csvMoney and csvCount', () => {
  it('writes rupees with two decimals, no symbol and no grouping', () => {
    expect(csvCell(csvMoney(1_000_000))).toBe('10000.00');
    expect(csvCell(csvMoney(88_500))).toBe('885.00');
    expect(csvCell(csvMoney(5))).toBe('0.05');
    expect(csvCell(csvMoney(0))).toBe('0.00');
    expect(csvCell(csvMoney(123_456_789_00))).toBe('123456789.00');
  });

  it('keeps a negative amount a number, with no apostrophe', () => {
    expect(csvCell(csvMoney(-12_550))).toBe('-125.50');
  });

  it('writes null as an empty cell and counts as whole numbers', () => {
    expect(csvCell(csvMoney(null))).toBe('');
    expect(csvCell(csvCount(null))).toBe('');
    expect(csvCell(csvCount(1234))).toBe('1234');
    expect(() => csvCount(1.5)).toThrow();
  });

  it('refuses an amount that is not a whole number of paise', () => {
    expect(() => csvMoney(1.5)).toThrow();
    expect(() => csvMoney(Number.NaN)).toThrow();
  });
});

describe('toCsv', () => {
  it('starts with a byte order mark and ends every row with a carriage return and a new line', () => {
    const text = toCsv(
      ['A', 'B'],
      [
        ['x', csvMoney(150)],
        [null, 'y,z'],
      ],
    );
    expect(text).toBe('﻿A,B\r\nx,1.50\r\n,"y,z"\r\n');
  });

  it('escapes the header row too', () => {
    expect(toCsv(['=A', 'B'], [])).toBe("﻿'=A,B\r\n");
  });
});
