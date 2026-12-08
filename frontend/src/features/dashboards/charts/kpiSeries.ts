import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { resolveAxes } from './axes';
import { isTime } from './barLayout';
import { columnValues } from './chartData';
import { columnDecimals, formatDateLabels, toNumber } from './format';
import { changeRatio } from './kpi';
import type { ChartProblem } from './problem';

export interface SeriesPoint {
  /** The date as the query returned it. */
  label: string;
  /** The date written in Arabic, as the chart axes write it. */
  shown: string;
  cell: Cell;
  value: number | null;
}

export interface KpiSeries {
  /** Sorted by date, oldest first. */
  points: SeriesPoint[];
  last: SeriesPoint;
  /** The point before the last; null for a series of one. */
  previous: SeriesPoint | null;
  /** The last against the one before as a ratio; null when either is NULL or the one before is zero. */
  change: number | null;
  money: boolean;
  /** Digits after the point of a DECIMAL column, for the numbers the line computes. */
  decimals: number | null;
}

export type KpiSeriesResult = { ok: true; series: KpiSeries } | { ok: false; problem: ChartProblem };

/**
 * The KPI over a time series (charts.md, "KPI over a time series"): a date
 * column in x and one value column in y, sorted by date here so the query's
 * order does not matter. The last row is the figure, the one before it the
 * comparison.
 */
export function computeKpiSeries(result: QueryResult, visual: VisualConfig): KpiSeriesResult {
  const { x, y } = resolveAxes(result, 'kpi', visual);
  const [valueColumn] = y;
  if (x === null || y.length !== 1 || valueColumn === undefined) {
    return { ok: false, problem: { kind: 'kpi_series_columns' } };
  }
  const missing = [x, valueColumn].find((column) => !result.columns.includes(column));
  if (missing !== undefined) {
    return { ok: false, problem: { kind: 'missing_column', column: missing } };
  }
  const dates = columnValues(result, result.columns.indexOf(x));
  const cells = columnValues(result, result.columns.indexOf(valueColumn));
  if (dates.some((date) => date !== null && !isTime(String(date)))) {
    return { ok: false, problem: { kind: 'kpi_series_columns' } };
  }
  const rows = dates.flatMap((date, index) => (date === null ? [] : [{ label: String(date), cell: cells[index] ?? null }]));
  if (rows.length === 0) {
    return { ok: false, problem: { kind: 'empty' } };
  }
  rows.sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  const shown = formatDateLabels(rows.map((row) => row.label));
  const points = rows.map((row, index): SeriesPoint => ({ ...row, shown: shown[index] ?? row.label, value: toNumber(row.cell) }));
  const last = points[points.length - 1];
  if (last === undefined) {
    return { ok: false, problem: { kind: 'empty' } };
  }
  const previous = points[points.length - 2] ?? null;
  return {
    ok: true,
    series: {
      points,
      last,
      previous,
      change: previous === null ? null : changeRatio(last.value, previous.value),
      money: visual.money.includes(valueColumn),
      decimals: columnDecimals(cells),
    },
  };
}
