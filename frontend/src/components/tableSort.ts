import type { Cell, QueryResult, TableColumn } from '../api/types';
import { isDate } from '../features/dashboards/charts/dates';
import { isNumericCell } from '../features/dashboards/charts/format';
import { addValue, pivotValue } from '../features/dashboards/charts/pivotTotals';
import { language } from '../i18n';
import { displayedCell } from './tableColumns';

export interface ColumnSort {
  column: string;
  dir: 'asc' | 'desc';
}

/** Clicking a header: ascending, then descending, then unsorted. Another column starts at ascending. */
export function nextSort(current: ColumnSort | null, column: string): ColumnSort | null {
  if (current === null || current.column !== column) {
    return { column, dir: 'asc' };
  }
  return current.dir === 'asc' ? { column, dir: 'desc' } : null;
}

type Compare = (a: Cell, b: Cell) => number;

/** Numbers by size, and no before yes. Long DECIMALs that one double stands for are told apart by all their digits. */
function bySize(a: Cell, b: Cell): number {
  const rough = Number(a) - Number(b);
  const [left, right] = rough === 0 && a !== b ? [pivotValue(a), pivotValue(b)] : [];
  return left === undefined || right === undefined ? rough : Number(addValue(left, { ...right, units: -right.units }).units);
}

/** The text of a stored date sorts as time does. */
function byTime(a: Cell, b: Cell): number {
  return a === b ? 0 : String(a) < String(b) ? -1 : 1;
}

// The page's own alphabet, with digits inside a name read as a number: "SKU-2" before "SKU-10".
const alphabet = new Intl.Collator(language.code, { numeric: true });

/** How a column's values follow each other, NULLs aside. One that the card writes as a word is read as that word. */
export function comparing(cells: readonly Cell[], column: TableColumn | undefined): Compare {
  if (column?.values === undefined) {
    if (cells.every((cell) => typeof cell === 'boolean' || isNumericCell(cell))) {
      return bySize;
    }
    if (cells.every((cell) => typeof cell === 'string' && isDate(cell))) {
      return byTime;
    }
  }
  const shown = (cell: Cell) => displayedCell(column, cell) ?? String(cell);
  return (a, b) => alphabet.compare(shown(a), shown(b));
}

/**
 * The rows in the order a reader asked of one column: NULLs last both ways, and equal rows as the query left them. It
 * is the result itself where no order is asked, or where none of its columns has that name any more.
 */
export function sortRows(result: QueryResult, sort: ColumnSort | null, columns: readonly TableColumn[] = []): QueryResult {
  const index = sort === null ? -1 : result.columns.indexOf(sort.column);
  if (sort === null || index === -1) {
    return result;
  }
  const at = (row: readonly Cell[]) => row[index] ?? null;
  const compare = comparing(result.rows.map(at).filter((cell) => cell !== null), columns.find(({ name }) => name === sort.column));
  const turn = sort.dir === 'asc' ? 1 : -1;
  const rows = [...result.rows].sort((left, right) => {
    const [a, b] = [at(left), at(right)];
    return a === null || b === null ? Number(a === null) - Number(b === null) : turn * compare(a, b);
  });
  return { ...result, rows };
}
