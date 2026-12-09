import type { BuilderBreakdown, BuilderMeasure, ColumnRef } from '../../api/builder';
import { uniqueName } from './defOps';
import { isComputedRef } from './refs';

function columnName(ref: ColumnRef): string {
  return isComputedRef(ref) ? ref.computed : ref.name;
}

/** The name a measure gets in the result until the person renames it: `count`, `sum_total`. English snake case. */
export function defaultMeasureName(measure: Pick<BuilderMeasure, 'fn'> & { column?: ColumnRef }, taken: readonly string[]): string {
  const base = measure.fn === 'count' || measure.column === undefined ? 'count' : `${measure.fn}_${columnName(measure.column)}`;
  return uniqueName(base, taken);
}

/** A breakdown by a date is named by its period (`month`), any other by its column. */
export function defaultBreakdownName(breakdown: Pick<BuilderBreakdown, 'column' | 'bucket'>, taken: readonly string[]): string {
  return uniqueName(breakdown.bucket ?? columnName(breakdown.column), taken);
}
