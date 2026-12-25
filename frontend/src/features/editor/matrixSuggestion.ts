import type { BuilderDef } from '../../api/builder';
import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import type { VisualSuggestion } from '../builder/suggestVisual';
import { ACROSS, countNames, pivotAxes, validAxes } from './rareAxes';

// A longer table than this is read as the rows it came in.
const DOWN = 60;

/**
 * The suggestion as the question's own answer allows it. Two names make a coloured table while there are few enough to
 * take in at once, the shorter list across the top; otherwise the rows stand as they came. Before the answer is in,
 * the question keeps the drawing it has.
 */
export function forAnswer(suggestion: VisualSuggestion, answer: QueryResult | null, drawn: ChartType): VisualSuggestion {
  const { x, col_col, y, money, reason } = suggestion;
  if (suggestion.type !== 'pivot' || x === null || col_col === undefined) return suggestion;
  const rows: VisualSuggestion = { type: 'table', reason, x: null, y: [], money };
  if (answer === null) return drawn === 'table' ? rows : suggestion;
  const axes = pivotAxes(answer, x, col_col);
  if (axes === null || !validAxes('pivot', { ...axes, y, money }, answer)) return rows;
  return countNames(answer, axes.x) <= DOWN && countNames(answer, axes.col_col) <= ACROSS ? { ...suggestion, ...axes } : rows;
}

/** Whether a measure's rows are parts of one whole. Only sums and counts are: averages added together are the total of nothing. */
export function makesTotal(def: BuilderDef | null, value: string | undefined): boolean {
  const measure = def?.measures.find((one) => one.as === value);
  return measure === undefined || measure.fn === 'sum' || measure.fn === 'count';
}

export function pivotTotals(def: BuilderDef | null, value: string | undefined): Pick<VisualConfig, 'totals'> {
  return makesTotal(def, value) ? {} : { totals: { rows: false, cols: false } };
}
