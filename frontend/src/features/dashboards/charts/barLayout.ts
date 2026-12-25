import type { ChartType, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { resolveAxes } from './axes';
import { axisLabels } from './chartData';

/** How one series of bars is drawn: a bar list (DESIGN.md, Bar list) or vertical columns on a canvas. */
export type BarLayout = 'list' | 'columns';

// A list longer than this scrolls inside its card; columns stay readable at any count.
const MAX_LIST_ROWS = 12;

// MySQL DATE, DATETIME and TIMESTAMP as text, or a month such as DATE_FORMAT(d, '%Y-%m').
const DATE = /^\d{4}-\d{2}(-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?)?$/;
// MySQL TIME, whose hours may pass 24.
const TIME = /^-?\d{1,3}:\d{2}(:\d{2}(\.\d+)?)?$/;

/** A date as MySQL sends it, whose text sorts as time does. */
export function isDate(label: string): boolean {
  return DATE.test(label);
}

/** A date or a time as MySQL sends it, which reads as a sequence rather than a name. */
export function isTime(label: string): boolean {
  return isDate(label) || TIME.test(label);
}

/**
 * The list reads best for a few categories, such as cities or statuses. Dates
 * and times are a sequence the eye follows left to right, so they are columns
 * at any count, like every other series of bars.
 */
export function barLayout(labels: string[]): BarLayout {
  if (labels.length > MAX_LIST_ROWS) {
    return 'columns';
  }
  const known = labels.filter((label) => label !== t('value.null'));
  return known.length > 0 && known.every(isTime) ? 'columns' : 'list';
}

/** How a bar-list row sits: its bar beside the value, or under the label and value in a narrow cell (DESIGN.md, Bar list). */
export type BarRow = 'inline' | 'stacked';

// Beside its value the longest bar leaves room at its end for the figure;
// under them it has the row to itself.
const LONGEST_BAR: Record<BarRow, number> = { inline: 76, stacked: 100 };

/**
 * A bar's width beside its value, as a CSS length. Where the row is too narrow for the longest figure, every bar gives
 * up the same share, so lengths stay in proportion: left to shrink on their own, the longest bars end up equal.
 * `figure` is that longest figure in characters, and `ch` is read in the bar's own font, which must be the figure's.
 */
export function inlineBar(value: number | null, largest: number, figure: number): string {
  const share = barWidth(value, largest, 'stacked') / 100;
  return `calc(max(0px, min(${String(LONGEST_BAR.inline)}%, 100% - ${String(figure)}ch - 10px)) * ${share.toFixed(4)})`;
}

/** A bar's width as a percentage of the space its row gives the bar. */
export function barWidth(value: number | null, largest: number, row: BarRow): number {
  if (value === null || largest <= 0) {
    return 0;
  }
  return (Math.max(value, 0) / largest) * LONGEST_BAR[row];
}

/**
 * Whether a widget draws a bar list. Before its result arrives only the
 * configuration is known, so a single series of bars is taken for a list.
 * Once it has arrived, the axes the settings leave empty are the picked ones.
 */
export function drawsBarList(type: ChartType, visual: VisualConfig, result: QueryResult | undefined): boolean {
  if (type !== 'bar') {
    return false;
  }
  if (result === undefined) {
    return visual.y.length === 1;
  }
  const { x, y } = resolveAxes(result, type, visual);
  return y.length === 1 && (x === null || barLayout(axisLabels(result, x)) === 'list');
}
