import type { Better, Cell, QueryResult } from '../../../api/types';
import { toNumber } from './format';
import type { ChartProblem } from './problem';

export interface Kpi {
  value: Cell;
  /** The value compared against, when the query returns two columns. */
  previous: Cell;
  /** Change from the previous value as a ratio (0.25 = +25%), or null when there is nothing to compare. */
  change: number | null;
}

export type KpiResult = { ok: true; kpi: Kpi } | { ok: false; problem: ChartProblem };

interface KpiColumns {
  current: number;
  previous: number | null;
}

// PROJECT_PLAN.md section 9: one column is the value; two columns must be
// named current_value and previous_value.
function kpiColumns(columns: string[]): KpiColumns | null {
  if (columns.length === 1) {
    return { current: 0, previous: null };
  }
  const current = columns.indexOf('current_value');
  const previous = columns.indexOf('previous_value');
  if (columns.length === 2 && current !== -1 && previous !== -1) {
    return { current, previous };
  }
  return null;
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

/** The KPI from the first row; a query for a KPI returns one row. */
export function computeKpi(result: QueryResult): KpiResult {
  const columns = kpiColumns(result.columns);
  if (columns === null) {
    return { ok: false, problem: { kind: 'kpi_columns' } };
  }
  const row = result.rows[0];
  if (row === undefined) {
    return { ok: false, problem: { kind: 'empty' } };
  }
  const value = row[columns.current] ?? null;
  if (columns.previous === null) {
    return { ok: true, kpi: { value, previous: null, change: null } };
  }
  const previous = row[columns.previous] ?? null;
  return { ok: true, kpi: { value, previous, change: changeRatio(toNumber(value), toNumber(previous)) } };
}
