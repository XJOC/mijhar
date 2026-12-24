import type { QueryResult } from '../../../api/types';
import { addValue, decimalText, pivotValue, type Decimal } from './pivotTotals';

export const MAX_ROWS = 500;
export const MAX_COLUMNS = 24;

export function fitsPivotAxis(result: QueryResult, index: number, role: 'row' | 'column'): boolean {
  if (result.truncated) return false;
  const labels = new Set<string>();
  const max = role === 'row' ? MAX_ROWS : MAX_COLUMNS;
  for (const row of result.rows) {
    const label = row[index];
    if (typeof label !== 'string') return false;
    labels.add(label);
    if (labels.size > max) return false;
  }
  return true;
}

export interface PivotFields {
  row: string;
  column: string;
  value: string;
}

export interface Pivot {
  rows: string[];
  cols: string[];
  cells: (string | null)[][];
  totals: (string | null)[];
  sums: (string | null)[];
  grand: string | null;
  duplicate: boolean;
}

type Problem = 'truncated' | 'empty' | 'columns' | 'dimension' | 'value' | 'rows' | 'cols';
type PivotResult = { ok: true; pivot: Pivot } | { ok: false; problem: Problem };
type Groups = Map<string, Map<string, Decimal | null>>;

function grid(groups: Groups, cols: string[], duplicate: boolean): Pivot {
  const sums = cols.map<Decimal | null>(() => null);
  const totals: (string | null)[] = [];
  const cells: Pivot['cells'] = [];
  let grand: Decimal | null = null;
  for (const group of groups.values()) {
    let total: Decimal | null = null;
    const row: (string | null)[] = [];
    for (const [i, col] of cols.entries()) {
      const value = group.get(col) ?? null;
      row.push(decimalText(value));
      if (value !== null) {
        total = addValue(total, value);
        sums[i] = addValue(sums[i] ?? null, value);
      }
    }
    cells.push(row);
    totals.push(decimalText(total));
    if (total !== null) {
      grand = addValue(grand, total);
    }
  }
  return { rows: [...groups.keys()], cols, cells, totals, sums: sums.map(decimalText), grand: decimalText(grand), duplicate };
}

/** Keep at most 500 × 24 pairs. The query supplies the aggregation and the order of both axes. */
export function computePivot(result: QueryResult, fields: PivotFields): PivotResult {
  if (result.truncated) {
    return { ok: false, problem: 'truncated' };
  }
  if (result.rows.length === 0) {
    return { ok: false, problem: 'empty' };
  }
  const { columns } = result;
  const names = [fields.row, fields.column, fields.value];
  const ambiguous = (name: string) => !columns.includes(name) || columns.indexOf(name) !== columns.lastIndexOf(name);
  if (new Set(names).size !== 3 || names.some(ambiguous)) {
    return { ok: false, problem: 'columns' };
  }
  const rowIndex = columns.indexOf(fields.row);
  const colIndex = columns.indexOf(fields.column);
  const valueIndex = columns.indexOf(fields.value);
  const groups: Groups = new Map();
  const cols = new Set<string>();
  let duplicate = false;
  for (const record of result.rows) {
    const row = record[rowIndex];
    const col = record[colIndex];
    if (typeof row !== 'string' || typeof col !== 'string') {
      return { ok: false, problem: 'dimension' };
    }
    let group = groups.get(row);
    if (!group) {
      if (groups.size === MAX_ROWS) {
        return { ok: false, problem: 'rows' };
      }
      group = new Map();
      groups.set(row, group);
    }
    // A first NULL still owns its pair.
    if (group.has(col)) {
      duplicate = true;
      continue;
    }
    cols.add(col);
    if (cols.size > MAX_COLUMNS) {
      return { ok: false, problem: 'cols' };
    }
    const cell = record[valueIndex];
    const value = cell === null ? null : pivotValue(cell);
    if (value === undefined) {
      return { ok: false, problem: 'value' };
    }
    group.set(col, value);
  }
  return { ok: true, pivot: grid(groups, [...cols], duplicate) };
}
