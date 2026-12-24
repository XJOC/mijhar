import type { QueryResult, VisualConfig } from '../../../api/types';
import { toChartData, type ChartData } from './chartData';
import { figureText } from './figure';
import { formatNumber, isDecimalText } from './format';
import { isComparison } from './palette';
import { addValue, decimalText, pivotValue, type Decimal } from './pivotTotals';
import type { ChartProblem } from './problem';

export interface HBar {
  result: QueryResult;
  /** The label column and one series per value column, as the chart types share them. */
  data: ChartData;
  /** The longest bar's value over every series: the scale all bars share. */
  largest: number;
  /** The first series' total over every row, shown or not. */
  total: number | string;
  /** Per series: a `previous_*` column is the comparison and draws in `prev`. */
  comparison: boolean[];
}

export type HBarResult = { ok: true; hbar: HBar } | { ok: false; problem: ChartProblem };

/** Only use source cells for real series. The folded "Other" series has no source column. */
export function barFigure(result: QueryResult, data: ChartData, row: number, at = 0): string | null {
  const series = data.series[at];
  if (series === undefined || series.values[row] === null || series.values[row] === undefined) {
    return null;
  }
  if (!data.other || at !== data.series.length - 1) {
    const cell = result.rows[row]?.[result.columns.indexOf(series.name)];
    if (typeof cell === 'string' && isDecimalText(cell)) {
      return formatNumber(cell);
    }
  }
  return figureText(series, row);
}

// From here a fraction is detail beside a bar: the exact figure stays in the row's name, its title and the table.
const WHOLE_FROM = 1000;

/** A figure as a list writes it beside its bar: whole where the list's largest is in the thousands. */
export function shortFigure(text: string | null, value: number | null, largest: number): string | null {
  if (text === null || value === null || largest < WHOLE_FROM || Math.abs(value) < 10 || !text.includes('.')) {
    return text;
  }
  return formatNumber(Math.round(value));
}

/** The row whose bar takes the colour: the lit one while a filter holds a mark, else the longest. The rest are pale. */
export function leadingRow(values: readonly (number | null)[], lit: number | null): number {
  if (lit !== null) {
    return lit;
  }
  return values.reduce<number>((best, value, index) => ((value ?? -Infinity) > (values[best] ?? -Infinity) ? index : best), 0);
}

/** Bar lengths may be rounded to doubles, but the footer needs the original cells. */
export function barTotal(result: QueryResult, data: ChartData): number | string {
  const [first] = data.series;
  if (first === undefined) {
    return 0;
  }
  const column = result.columns.indexOf(first.name);
  let sum: Decimal | null = null;
  for (const [index, row] of result.rows.entries()) {
    if (first.values[index] === null) {
      continue;
    }
    const value = pivotValue(row[column]);
    if (value !== undefined) {
      sum = addValue(sum, value);
    }
  }
  if (sum?.scale === 0 && Number.isSafeInteger(Number(sum.units))) {
    return Number(sum.units);
  }
  return decimalText(sum) ?? 0;
}

/** Horizontal bars read the result as vertical ones do; only the drawing differs. */
export function computeHBar(result: QueryResult, visual: VisualConfig): HBarResult {
  const chart = toChartData(result, visual, 'bar');
  if (!chart.ok) {
    return chart;
  }
  const { data } = chart;
  return {
    ok: true,
    hbar: {
      result,
      data,
      largest: Math.max(0, ...data.series.flatMap((series) => series.values.map((value) => value ?? 0))),
      total: barTotal(result, data),
      comparison: data.series.map((series) => isComparison(series.name)),
    },
  };
}
