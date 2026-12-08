import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { resolveAxes } from './axes';
import { axisLabels, columnValues } from './chartData';
import { toNumber } from './format';
import type { ChartProblem } from './problem';

export interface FunnelStep {
  name: string;
  cell: Cell;
  value: number | null;
  /** The count as a share of the first step; 1 for the first. A NULL count is 0. */
  share: number;
  /** The count against the step before, which can pass 1; null for the first step or after a zero. */
  conversion: number | null;
}

export interface Funnel {
  steps: FunnelStep[];
  /** The index of the lowest conversion (the first of equals); null with fewer than two steps. */
  worst: number | null;
  money: boolean;
}

export type FunnelResult = { ok: true; funnel: Funnel } | { ok: false; problem: ChartProblem };

function conversion(value: number | null, before: number | null): number | null {
  return value === null || before === null || before === 0 ? null : value / before;
}

function lowest(steps: readonly FunnelStep[]): number | null {
  let worst: number | null = null;
  let lowestSoFar = Infinity;
  steps.forEach((step, index) => {
    if (step.conversion !== null && step.conversion < lowestSoFar) {
      lowestSoFar = step.conversion;
      worst = index;
    }
  });
  return worst;
}

/**
 * The funnel's steps in the query's order (charts.md, "Funnel"). Every share
 * is of the first step, so a first step that is zero or NULL cannot be drawn.
 */
export function computeFunnel(result: QueryResult, visual: VisualConfig): FunnelResult {
  const { x, y } = resolveAxes(result, 'funnel', visual);
  const [valueColumn] = y;
  if (x === null || valueColumn === undefined) {
    return { ok: false, problem: { kind: 'no_axis' } };
  }
  const missing = [x, valueColumn].find((column) => !result.columns.includes(column));
  if (missing !== undefined) {
    return { ok: false, problem: { kind: 'missing_column', column: missing } };
  }
  if (result.rows.length === 0) {
    return { ok: false, problem: { kind: 'empty' } };
  }
  const names = axisLabels(result, x);
  const cells = columnValues(result, result.columns.indexOf(valueColumn));
  const values = cells.map(toNumber);
  const first = values[0] ?? null;
  if (first === null || first <= 0) {
    return { ok: false, problem: { kind: 'funnel_first_zero' } };
  }
  const steps = names.map(
    (name, index): FunnelStep => ({
      name,
      cell: cells[index] ?? null,
      value: values[index] ?? null,
      share: (values[index] ?? 0) / first,
      conversion: index === 0 ? null : conversion(values[index] ?? null, values[index - 1] ?? null),
    }),
  );
  return { ok: true, funnel: { steps, worst: lowest(steps), money: visual.money.includes(valueColumn) } };
}
