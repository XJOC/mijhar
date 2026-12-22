import type { QueryResult } from '../../api/types';

/** A place where a spreadsheet would start reading a formula: the start of a cell, or after what may split it. */
const FORMULA_START = /(?<=^|[;\t\r\n])(?=[=+\-@\t\r])/g;

/** DECIMAL and long integers arrive as text; a negative one is a number, not a formula. */
const NEGATIVE_NUMBER = /^-\d+(\.\d+)?$/;

/** One cell, with the guard `csv.rs` gives a CSV, quoted when it holds what separates cells. */
function cellText(value: QueryResult['rows'][number][number]): string {
  if (value === null) {
    return '';
  }
  if (typeof value !== 'string' || NEGATIVE_NUMBER.test(value)) {
    return String(value);
  }
  const guarded = value.replace(FORMULA_START, "'");
  return /[\t\r\n"]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

/** The result as a spreadsheet pastes it: a line of column names, then the rows, with a tab between cells. */
export function resultToText({ columns, rows }: QueryResult): string {
  return [columns, ...rows].map((row) => row.map(cellText).join('\t')).join('\n');
}
