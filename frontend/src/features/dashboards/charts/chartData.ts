import type { Cell, ChartType, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { toNumber } from './format';
import type { ChartProblem } from './problem';

/** The chart types drawn on a canvas; KPI and table have their own components. */
export type PlotType = Exclude<ChartType, 'kpi' | 'table'>;

export interface Series {
  name: string;
  /** null where the cell is NULL or not a number: the chart leaves a gap. */
  values: (number | null)[];
  /** Listed in `visual_config.money`: its values are riyal amounts. */
  money: boolean;
}

export interface ChartData {
  labels: string[];
  series: Series[];
}

export type ChartDataResult = { ok: true; data: ChartData } | { ok: false; problem: ChartProblem };

function labelText(cell: Cell): string {
  return cell === null ? t('value.null') : String(cell);
}

function columnValues(result: QueryResult, index: number): Cell[] {
  return result.rows.map((row) => row[index] ?? null);
}

/** The x axis labels, one per row; a NULL cell is marked. */
export function axisLabels(result: QueryResult, column: string): string[] {
  return columnValues(result, result.columns.indexOf(column)).map(labelText);
}

/**
 * Picks the x labels and one series per y column. Configuration problems are
 * reported before an empty result, because they are what the editor must fix.
 */
export function toChartData(result: QueryResult, visual: VisualConfig, type: PlotType): ChartDataResult {
  if (visual.x === null || visual.y.length === 0) {
    return { ok: false, problem: { kind: 'no_axis' } };
  }
  if (type === 'pie' && visual.y.length > 1) {
    return { ok: false, problem: { kind: 'pie_multiple_values' } };
  }
  const missing = [visual.x, ...visual.y].find((column) => !result.columns.includes(column));
  if (missing !== undefined) {
    return { ok: false, problem: { kind: 'missing_column', column: missing } };
  }
  if (result.rows.length === 0) {
    return { ok: false, problem: { kind: 'empty' } };
  }
  const labels = axisLabels(result, visual.x);
  const series = visual.y.map((name) => ({
    name,
    values: columnValues(result, result.columns.indexOf(name)).map(toNumber),
    money: visual.money.includes(name),
  }));
  return { ok: true, data: { labels, series } };
}
