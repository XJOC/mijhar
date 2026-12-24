import { describe, expect, it } from 'vitest';

import { resultToText } from './copyText';

const cells = (...row: (string | number | boolean | null)[]) =>
  resultToText({ columns: row.map((_, index) => `c${String(index)}`), rows: [row], truncated: false }).split('\n').slice(1).join('\n');

describe('resultToText', () => {
  it('writes the column names, then a line for each row, with tabs between', () => {
    const result = { columns: ['المدينة', 'total'], rows: [['جدة', 5], ['الرياض', 7.5]], truncated: false };
    expect(resultToText(result)).toBe('المدينة\ttotal\nجدة\t5\nالرياض\t7.5');
  });

  it('leaves a missing value empty and writes the others as they are', () => {
    expect(cells(null, 0, -3, true, false, '')).toBe('\t0\t-3\ttrue\tfalse\t');
  });

  it('quotes text that holds a tab, a line break or a quote', () => {
    expect(cells('a\tb', 'x\ny', 'say "hi"', 'a,b')).toBe('"a\tb"\t"x\ny"\t"say ""hi"""\ta,b');
  });

  it('keeps text a spreadsheet would run as a formula as text', () => {
    expect(cells('=1+1', '+966500000000', '-cmd', '@SUM(A1)', 'بيان;=1')).toBe("'=1+1\t'+966500000000\t'-cmd\t'@SUM(A1)\tبيان;'=1");
    expect(cells('a\n=1')).toBe('"a\n\'=1"');
    expect(cells('\t=1')).toBe('"\'\t\'=1"');
  });

  it('keeps a negative number that arrived as text a number', () => {
    expect(cells('-47.10', '-9007199254740993')).toBe('-47.10\t-9007199254740993');
  });

  it('guards the column names too', () => {
    expect(resultToText({ columns: ['=x'], rows: [], truncated: false })).toBe("'=x");
  });
});
