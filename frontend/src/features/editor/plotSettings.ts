import type { ChartType, VisualConfig } from '../../api/types';
import { toNumber } from '../dashboards/charts/format';
import type { ChartProblem } from '../dashboards/charts/problem';

export type PlotSettings = Pick<VisualConfig, 'col_col' | 'stack' | 'goal'>;

const isPlain = (type: ChartType) => type === 'bar' || type === 'line' || type === 'area';

/** One value drawn against an axis can be split by one more column. */
export function canSplit(type: ChartType, { x, y }: VisualConfig): boolean {
  return isPlain(type) && x !== null && y.length === 1;
}

/** Stacking needs two series at least that stand on the axis: value columns, where a combo's lines do not count, or a split. */
export function canStack(type: ChartType, visual: VisualConfig): boolean {
  if (type === 'combo') {
    return visual.y.filter((name) => !(visual.lines ?? []).includes(name)).length > 1;
  }
  return (type === 'bar' || type === 'area') && (visual.y.length > 1 || splitOf(type, visual) !== undefined);
}

function splitOf(type: ChartType, visual: VisualConfig): string | undefined {
  const name = visual.col_col;
  return canSplit(type, visual) && name && name !== visual.x && !visual.y.includes(name) ? name : undefined;
}

/** The settings of a plot against axes that the server takes together; what it would refuse is left out. */
export function plotSettings(type: ChartType, visual: VisualConfig): PlotSettings {
  const split = splitOf(type, visual);
  const stack = visual.stack && canStack(type, visual) ? visual.stack : undefined;
  const { goal } = visual;
  const marks = (isPlain(type) || type === 'combo') && stack !== 'percent' && goal && 'value' in goal;
  return { ...(split === undefined ? {} : { col_col: split }), ...(stack === undefined ? {} : { stack }), ...(marks ? { goal } : {}) };
}

/** A goal still being typed, or one no axis can show. */
export function plotProblem(type: ChartType, visual: VisualConfig): ChartProblem | null {
  const { goal } = plotSettings(type, visual);
  return goal && 'value' in goal && (toNumber(goal.value) ?? 0) <= 0 ? { kind: 'plot_goal' } : null;
}

/** The card with these settings changed. One set to undefined goes: absent is how the server reads its default. */
export function withPlot(visual: VisualConfig, change: { [K in keyof PlotSettings]: PlotSettings[K] | undefined }): VisualConfig {
  const { col_col, stack, goal, ...rest } = { ...visual, ...change };
  return { ...rest, ...(col_col === undefined ? {} : { col_col }), ...(stack === undefined ? {} : { stack }), ...(goal === undefined ? {} : { goal }) };
}
