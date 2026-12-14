import type { QueryResult, VisualConfig } from '../../../api/types';
import { toChartData, type ChartData } from './chartData';
import { isComparison } from './palette';
import { addValue, decimalText, pivotValue, type Decimal } from './pivotTotals';
import type { ChartProblem } from './problem';

export interface HBar {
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
      data,
      largest: Math.max(0, ...data.series.flatMap((series) => series.values.map((value) => value ?? 0))),
      total: barTotal(result, data),
      comparison: data.series.map((series) => isComparison(series.name)),
    },
  };
}
