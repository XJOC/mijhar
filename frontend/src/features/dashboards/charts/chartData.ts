import type { Cell, ChartType, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { resolveAxes } from './axes';
import { formatDateLabels } from './dates';
import { columnDecimals, toNumber } from './format';
import { isComparison, PALETTE_SLOTS } from './palette';
import type { ChartProblem } from './problem';
import { splitData, type Split } from './splitData';

/** The chart types ResultChart draws on a canvas; every other type has its own component. */
export type PlotType = Extract<ChartType, 'line' | 'bar' | 'area' | 'pie'>;

export interface Series {
  /** The result's column, which says what kind of series it is. */
  name: string;
  /** What the person calls that column, when it is another word. */
  label?: string;
  /** null where the cell is NULL or not a number: the chart leaves a gap. */
  values: (number | null)[];
  /** Listed in `visual_config.money`: its values are riyal amounts. */
  money: boolean;
  /** Digits after the point the column was sent with (a DECIMAL's scale); null for plain numbers. */
  decimals: number | null;
}

export interface ChartData {
  /** The x values as returned, which decide the layout and whether a label may be cut. */
  labels: string[];
  /** The labels as drawn on the axis and in the tooltip: dates in Arabic, the rest as returned. */
  shown: string[];
  series: Series[];
  /** The last series (the last slice in a pie) is the combined "أخرى" entry. */
  other: boolean;
  /** The query's row each label came from, where rows were combined. */
  sliceRows?: number[];
  /** The series are the values of a second column. */
  split?: Split;
  /** The series stand on each other, as amounts or as shares of their sum. */
  stack?: 'stacked' | 'percent';
  /** A fixed value the plot marks with a line. */
  goal?: number;
}

/** The data while series and slices are folded; the shown labels follow from the result. */
type Folding = Omit<ChartData, 'shown'>;

/** A series as a legend, a tooltip or a sentence names it. */
export function seriesLabel({ label, name }: Series): string {
  return label ?? name;
}

export type ChartDataResult = { ok: true; data: ChartData } | { ok: false; problem: ChartProblem };

function labelText(cell: Cell): string {
  return cell === null ? t('value.null') : String(cell);
}

export function columnValues(result: QueryResult, index: number): Cell[] {
  return result.rows.map((row) => row[index] ?? null);
}

/** The x axis labels, one per row; a NULL cell is marked. */
export function axisLabels(result: QueryResult, column: string): string[] {
  return columnValues(result, result.columns.indexOf(column)).map(labelText);
}

/**
 * Picks the x labels and one series per y column, taking the axes the settings
 * leave empty from the result (see `resolveAxes`). Configuration problems are
 * reported before an empty result, because they are what the editor must fix.
 */
export function toChartData(result: QueryResult, visual: VisualConfig, type: PlotType): ChartDataResult {
  const { x, y } = resolveAxes(result, type, visual);
  if (x === null || y.length === 0) {
    return { ok: false, problem: { kind: 'no_axis' } };
  }
  if (type === 'pie' && y.length > 1) {
    return { ok: false, problem: { kind: 'pie_multiple_values' } };
  }
  const [value] = y;
  const by = type !== 'pie' && y.length === 1 ? visual.col_col : undefined;
  const missing = [x, ...y, ...(by === undefined ? [] : [by])].find((column) => !result.columns.includes(column));
  if (missing !== undefined) {
    return { ok: false, problem: { kind: 'missing_column', column: missing } };
  }
  if (result.rows.length === 0) {
    return { ok: false, problem: { kind: 'empty' } };
  }
  if (by !== undefined && value !== undefined) {
    const split = splitData(result, { x, y: value, split: by }, visual);
    return 'kind' in split ? { ok: false, problem: split } : withSettings({ ...split, shown: formatDateLabels(split.labels) }, visual, type);
  }
  const labels = axisLabels(result, x);
  const series = y.map((name) => {
    const cells = columnValues(result, result.columns.indexOf(name));
    const label = visual.table_columns?.find((column) => column.name === name)?.label;
    return {
      name,
      ...(label === undefined ? {} : { label }),
      values: cells.map(toNumber),
      money: visual.money.includes(name),
      decimals: columnDecimals(cells),
    };
  });
  // Chart.js sizes slices by magnitude, so a negative slice would contradict its share.
  if (type === 'pie' && series[0]?.values.some((value) => value !== null && value < 0)) {
    return { ok: false, problem: { kind: 'pie_negative' } };
  }
  const data = { labels, series, other: false };
  const folded = type === 'pie' ? foldSlices(data) : foldSeries(data);
  return withSettings({ ...folded, shown: formatDateLabels(folded.labels) }, visual, type);
}

/** Stacking and the goal, where the type draws them. One series alone has nothing to stand on. */
function withSettings(data: ChartData, visual: VisualConfig, type: PlotType): ChartDataResult {
  const stack = (type === 'bar' || type === 'area') && data.series.length > 1 ? visual.stack : undefined;
  if (stack === 'percent' && data.series.some(({ values }) => values.some((value) => value !== null && value < 0))) {
    return { ok: false, problem: { kind: 'percent_negative' } };
  }
  const goal = type !== 'pie' && visual.stack !== 'percent' && visual.goal !== undefined && 'value' in visual.goal ? Number(visual.goal.value) : undefined;
  return { ok: true, data: { ...data, ...(stack === undefined ? {} : { stack }), ...(goal === undefined ? {} : { goal }) } };
}

/** Adds up a row across series; NULL where every one is NULL, as a gap stays a gap. */
function sumAcross(series: Series[], index: number): number | null {
  const present = series.map((one) => one.values[index] ?? null).filter((value) => value !== null);
  return present.length === 0 ? null : present.reduce((sum, value) => sum + value, 0);
}

/** The widest scale among the folded columns, so no digit of theirs is hidden. */
function foldedDecimals(series: Series[]): number | null {
  const scales = series.map((one) => one.decimals).filter((value) => value !== null);
  return scales.length === 0 ? null : Math.max(...scales);
}

/** Value series past the fifth become one "أخرى"; a comparison series stays apart and keeps prev. */
function foldSeries(data: Folding): Folding {
  const values = data.series.filter((series) => !isComparison(series.name));
  if (values.length <= PALETTE_SLOTS) {
    return data;
  }
  const rest = values.slice(PALETTE_SLOTS);
  const kept = data.series.filter((series) => !rest.includes(series));
  const other: Series = {
    name: t('chart.other'),
    values: data.labels.map((_, index) => sumAcross(rest, index)),
    money: rest.every((series) => series.money),
    decimals: foldedDecimals(rest),
  };
  return { ...data, series: [...kept, other], other: true };
}

/** A line joins two periods at least: one alone would be a dot too small to find, so it stands as a column. */
export function drawnAs(type: PlotType, data: ChartData): PlotType {
  return data.shown.length === 1 && (type === 'line' || type === 'area') ? 'bar' : type;
}

// Keep the first twelve in query order. A 1% floor bounds the rest to at most 100 names.
const PIE_NAMES = 12;

function foldSlices(data: Folding): Folding {
  const [series] = data.series;
  if (series === undefined || data.labels.length <= PIE_NAMES) {
    return data;
  }
  const minimum = series.values.reduce<number>((sum, value) => sum + (value ?? 0), 0) / 100;
  const sliceRows: number[] = [];
  let combined: number | null = null;
  for (const [index, value] of series.values.entries()) {
    if (index < PIE_NAMES || (value !== null && value > 0 && value >= minimum)) {
      sliceRows.push(index);
    } else if (value !== null) {
      combined = (combined ?? 0) + value;
    }
  }
  // Replacing a single name with "Other" would only lose information.
  if (series.values.length - sliceRows.length < 2) {
    return data;
  }
  return {
    labels: [...sliceRows.map((index) => data.labels[index] ?? ''), t('chart.other')],
    series: [{ ...series, values: [...sliceRows.map((index) => series.values[index] ?? null), combined] }],
    other: true,
    sliceRows,
  };
}
