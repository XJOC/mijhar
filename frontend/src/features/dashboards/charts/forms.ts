import type { ChartType, QueryResult, VisualConfig } from '../../../api/types';
import { resolveAxes } from './axes';
import { isTime } from './barLayout';
import { axisLabels } from './chartData';

// More columns than this are hairlines; a line still reads.
const MOST_COLUMNS = 62;

/**
 * The drawings a reader can switch an answer between, its own first and the table last: over time columns stand beside
 * a line, since a sequence reads both ways. Nothing is saved, so whoever sees the answer may choose.
 */
export function answerForms(type: ChartType, visual: VisualConfig, result: QueryResult | undefined): readonly ChartType[] {
  // Under these the rows are not the answer: single days under a comparison of periods, and every level's totals beside
  // what they add up under a pivot in levels.
  if (visual.period !== undefined || result?.period !== undefined || visual.pivot_levels !== undefined) {
    return [];
  }
  if (result === undefined || (type !== 'bar' && type !== 'line' && type !== 'area')) {
    return [type, 'table'];
  }
  const { x, y } = resolveAxes(result, type, visual);
  const labels = x === null || !result.columns.includes(x) ? [] : [...new Set(axisLabels(result, x))];
  const overTime = labels.length > 1 && labels.every(isTime);
  if (!overTime || (type !== 'bar' && labels.length > MOST_COLUMNS)) {
    return [type, 'table'];
  }
  // One series fills to its base; several would hide each other.
  const flow = y.length === 1 && visual.col_col === undefined ? 'area' : 'line';
  return type === 'bar' ? ['bar', flow, 'table'] : [type, 'bar', 'table'];
}
