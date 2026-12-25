import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { resolveAxes } from './axes';
import { isTime } from './barLayout';
import { columnValues } from './chartData';
import { formatDateLabels, writesDays } from './dates';
import { columnDecimals, toNumber } from './format';
import { changeRatio } from './kpi';
import { computeKpiPeriods, type KpiPeriodOptions, type KpiPeriods } from './kpiPeriods';
import { pivotValue } from './pivotTotals';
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

/** When the figure before the last is of, as its sentence says it: "in November", "on December 6". */
export function whenBefore({ points }: Pick<KpiSeries, 'points'>, previous: SeriesPoint): string {
  return t(writesDays(points.map((point) => point.label)) ? 'kpi.on' : 'kpi.in').replace('{period}', previous.shown);
}

type SeriesError = { ok: false; problem: ChartProblem };
export type KpiSeriesResult = { ok: true; series: KpiSeries } | SeriesError;
type KpiPeriodResult = { ok: true; periods: KpiPeriods; money: boolean; decimals: number } | SeriesError;

function periodResult(result: QueryResult, visual: VisualConfig, options: KpiPeriodOptions, date: string, measure: string): KpiPeriodResult {
  const { columns } = result;
  const dateIndex = columns.indexOf(date);
  const valueIndex = columns.indexOf(measure);
  if (visual.kpi_mode !== 'series' || !date || !measure || date === measure ||
    columns.lastIndexOf(date) !== dateIndex || columns.lastIndexOf(measure) !== valueIndex) {
    return { ok: false, problem: { kind: 'kpi_series_columns' } };
  }
  const money = visual.money.includes(measure);
  // The server guarantees DATE buckets only in these two board zones.
  if (options.timeZone !== 'UTC' && options.timeZone !== 'Asia/Riyadh') {
    return { ok: true, periods: { status: 'invalid_time' }, money, decimals: 0 };
  }
  if (result.truncated) return { ok: true, periods: { status: 'truncated' }, money, decimals: 0 };

  const points = [];
  let decimals = 0;
  for (const row of result.rows) {
    const label = row[dateIndex];
    const cell = row[valueIndex] ?? null;
    const decimal = pivotValue(cell);
    if (typeof label !== 'string' || typeof cell === 'boolean' || (cell !== null && decimal === undefined)) {
      return { ok: true, periods: { status: 'invalid_series' }, money, decimals: 0 };
    }
    points.push({ label, value: cell });
    decimals = Math.max(decimals, decimal?.scale ?? 0);
  }
  // Intl.NumberFormat accepts at most 100 fraction digits.
  if (decimals > 100) return { ok: true, periods: { status: 'overflow' }, money, decimals: 0 };
  return { ok: true, periods: computeKpiPeriods(points, options, visual.better), money, decimals };
}

/**
 * The KPI over a time series (charts.md, "KPI over a time series"): a date
 * column in x and one value column in y, sorted by date here so the query's
 * order does not matter. Explicit periods replace the last-two-point result
 * entirely, so an incomplete comparison cannot show a fallback change.
 */
export function computeKpiSeries(result: QueryResult, visual: VisualConfig): KpiSeriesResult;
export function computeKpiSeries(result: QueryResult, visual: VisualConfig, options: KpiPeriodOptions): KpiPeriodResult;
export function computeKpiSeries(result: QueryResult, visual: VisualConfig, options?: KpiPeriodOptions): KpiSeriesResult | KpiPeriodResult {
  const marked = ('period' in visual && visual.period !== undefined) || ('period' in result && result.period !== undefined);
  if (marked && options === undefined) return { ok: false, problem: { kind: 'kpi_series_columns' } };
  const { x, y } = options === undefined ? resolveAxes(result, 'kpi', visual) : visual;
  const [valueColumn] = y;
  if (x === null || y.length !== 1 || valueColumn === undefined) {
    return { ok: false, problem: { kind: 'kpi_series_columns' } };
  }
  const missing = [x, valueColumn].find((column) => !result.columns.includes(column));
  if (missing !== undefined) {
    return { ok: false, problem: { kind: 'missing_column', column: missing } };
  }
  if (options !== undefined) return periodResult(result, visual, options, x, valueColumn);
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
