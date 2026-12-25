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

/**
 * Whether a result's name still goes by its choice, and changes with it: nobody wrote it, and it is not one of the
 * names a saved question opened with, which alerts and links outside it may hold.
 */
export function followsChoice(name: string, byDefault: string, kept: readonly string[] = []): boolean {
  return name === byDefault && !kept.includes(name);
}

/** A breakdown by a date is named by its period (`month`), any other by its column. */
export function defaultBreakdownName(breakdown: Pick<BuilderBreakdown, 'column' | 'bucket'>, taken: readonly string[]): string {
  return uniqueName(breakdown.bucket ?? columnName(breakdown.column), taken);
}
