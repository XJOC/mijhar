import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { resolveAxes } from './axes';
import { columnDecimals, toNumber } from './format';
import type { ChangeTone } from './kpi';
import type { ChartProblem } from './problem';

export interface Progress {
  value: Cell;
  valueNumber: number | null;
  /** The goal as a cell, so a DECIMAL goal keeps its digits. */
  goalCell: Cell;
  goal: number;
  /** value / goal; null for a NULL value. */
  ratio: number | null;
  over: boolean;
  /** What is left to reach the goal; null past it or for a NULL value. */
  remaining: number | null;
  /** How far past the goal as a ratio of the goal; null when not past it. */
  overshoot: number | null;
  /** The accent fill as a share of the track, 0 to 1. */
  fill: number;
  /** Where the goal tick sits on the track, 0 to 1. */
  goalAt: number;
  /** Past the goal: good, or bad when `better` is "down" (a budget). */
  tone: ChangeTone;
  money: boolean;
  /** Digits after the point shared by the value and the goal, for the numbers computed from them. */
  decimals: number | null;
}

export type ProgressResult = { ok: true; progress: Progress } | { ok: false; problem: ChartProblem };

type Located = { ok: true; valueColumn: string; goalColumn: string | null; goalText: string | null } | { ok: false; problem: ChartProblem };

/** The columns the card reads, checked against the result, and the goal as the settings give it. */
function locate(result: QueryResult, visual: VisualConfig): Located {
  const [valueColumn] = resolveAxes(result, 'progress', visual).y;
  if (valueColumn === undefined) {
    return { ok: false, problem: { kind: 'no_value' } };
  }
  const goal = visual.goal ?? null;
  if (goal === null) {
    return { ok: false, problem: { kind: 'progress_goal' } };
  }
  const goalColumn = 'column' in goal ? goal.column : null;
  const missing = [valueColumn, goalColumn].find((column) => column !== null && !result.columns.includes(column));
  if (missing !== undefined && missing !== null) {
    return { ok: false, problem: { kind: 'missing_column', column: missing } };
  }
  return { ok: true, valueColumn, goalColumn, goalText: 'value' in goal ? goal.value : null };
}

/**
 * The progress bar's figures from the first row (charts.md, "Progress bar"):
 * past the goal the track's scale becomes the value, so the goal tick moves
 * inward and the overshoot continues beyond it.
 */
export function computeProgress(result: QueryResult, visual: VisualConfig): ProgressResult {
  const located = locate(result, visual);
  if (!located.ok) {
    return located;
  }
  const row = result.rows[0];
  if (row === undefined) {
    return { ok: false, problem: { kind: 'empty' } };
  }
  const value = row[result.columns.indexOf(located.valueColumn)] ?? null;
  const goalCell = located.goalColumn === null ? located.goalText : (row[result.columns.indexOf(located.goalColumn)] ?? null);
  const goal = toNumber(goalCell);
  if (goal === null || goal <= 0) {
    return { ok: false, problem: { kind: 'progress_goal' } };
  }
  const valueNumber = toNumber(value);
  const over = valueNumber !== null && valueNumber > goal;
  const scale = Math.max(valueNumber ?? 0, goal);
  return {
    ok: true,
    progress: {
      value,
      valueNumber,
      goalCell,
      goal,
      ratio: valueNumber === null ? null : valueNumber / goal,
      over,
      remaining: valueNumber === null || over ? null : goal - valueNumber,
      overshoot: over ? (valueNumber - goal) / goal : null,
      fill: Math.max(Math.min(valueNumber ?? 0, goal), 0) / scale,
      goalAt: goal / scale,
      tone: over ? (visual.better === 'down' ? 'bad' : 'good') : 'flat',
      money: visual.money.includes(located.valueColumn),
      decimals: columnDecimals([value, goalCell]),
    },
  };
}
