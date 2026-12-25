import type { Better, Cell, QueryResult, VisualConfig } from '../../../api/types';
import { tableColumns } from '../../../components/tableColumns';
import { formatFigure } from './figure';
import { figureEm, splitFraction } from './figureWidth';
import { isNumericCell, toNumber } from './format';
import type { ChartProblem } from './problem';

export interface Kpi {
  value: Cell;
  /** The value compared against, when the query returns two columns. */
  previous: Cell;
  /** Change from the previous value as a ratio (0.25 = +25%), or null when there is nothing to compare. */
  change: number | null;
}

export type KpiResult = { ok: true; kpi: Kpi } | { ok: false; problem: ChartProblem };

// Columns by these names are one number and what it is measured against (PROJECT_PLAN.md section 9).
const CURRENT = 'current_value';
const PREVIOUS = 'previous_value';

/**
 * The column of a number that stands alone: the one the card names, as a number moved from another system does, else
 * the one whose name says it. Null when nothing says which, and the row is read whole.
 */
function loneColumn(columns: readonly string[], y: readonly string[]): number | null {
  const named = y.length === 1 ? columns.indexOf(y[0] ?? '') : -1;
  const at = named === -1 ? columns.indexOf(CURRENT) : named;
  return at === -1 ? null : at;
}

/** One of the numbers a card shows together, under its column's name. */
export interface NamedNumber {
  column: string;
  name: string;
  cell: Cell;
}

/**
 * The columns of a row where nothing says which one is meant are numbers of their own, each read by its name: the
 * person's for it, and in their order. Null when the card shows one number.
 */
export function severalNumbers({ columns, rows }: QueryResult, { y, table_columns: settings }: Pick<VisualConfig, 'y' | 'table_columns'>): NamedNumber[] | null {
  const [row] = rows;
  if (row === undefined || columns.length < 2 || loneColumn(columns, y) !== null) {
    return null;
  }
  return tableColumns(columns, settings).map(({ name, index, pref }) => ({ column: name, name: pref?.label ?? name, cell: row[index] ?? null }));
}

/** The width of the longest of them in em, so all are written in one size and stay comparable. */
export function widestFigure(numbers: readonly NamedNumber[], money: readonly string[]): number {
  return Math.max(...numbers.map(({ column, cell }) => {
    const [whole, fraction] = isNumericCell(cell) ? splitFraction(formatFigure(cell)) : [formatFigure(cell), ''];
    return figureEm(whole, fraction, money.includes(column) && isNumericCell(cell));
  }));
}

/** Whether the card's number is an amount. A value and its previous are one measure, so either column says it for both. */
export function isAmount(columns: readonly string[], { y, money }: Pick<VisualConfig, 'y' | 'money'>): boolean {
  const at = loneColumn(columns, y);
  return (at === null || columns[at] === CURRENT ? columns : columns.slice(at, at + 1)).some((column) => money.includes(column));
}

export function changeRatio(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) {
    return null;
  }
  // Dividing by the magnitude keeps the sign meaning "went up" when the previous value was negative.
  return (current - previous) / Math.abs(previous);
}

/** Whether a change is good news, bad news or none: `better` says which way is good. */
export type ChangeTone = 'good' | 'bad' | 'flat';

export function changeTone(change: number, better: Better): ChangeTone {
  if (change === 0) {
    return 'flat';
  }
  return change > 0 === (better === 'up') ? 'good' : 'bad';
}

/** The KPI from the first row, which is all a query for a KPI returns: its lone number, against the previous one if the row has it. */
export function computeKpi(result: QueryResult, y: readonly string[] = []): KpiResult {
  const row = result.rows[0];
  if (row === undefined) {
    return { ok: false, problem: { kind: 'empty' } };
  }
  const at = loneColumn(result.columns, y) ?? 0;
  const value = row[at] ?? null;
  const previous = result.columns[at] === CURRENT ? (row[result.columns.indexOf(PREVIOUS)] ?? null) : null;
  return { ok: true, kpi: { value, previous, change: changeRatio(toNumber(value), toNumber(previous)) } };
}
