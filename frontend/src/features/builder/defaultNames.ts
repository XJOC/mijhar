import type { Bucket, BuilderBreakdown, BuilderMeasure, ColumnRef } from '../../api/builder';
import { uniqueName } from './defOps';
import { MEASURE_FNS } from './fnWords';
import { isComputedRef } from './refs';

/** The periods a date is read by, the shortest first. */
export const BUCKETS: readonly Bucket[] = ['day', 'week', 'month', 'quarter', 'year'];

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

function ownNames(choice: BuilderMeasure | BuilderBreakdown): string[] {
  if ('bucket' in choice) return [columnName(choice.column), ...BUCKETS];
  return ['count', ...(choice.fn === 'count' ? [] : MEASURE_FNS.map((fn) => `${fn}_${columnName(choice.column)}`))];
}

/**
 * Whether somebody wrote the name of a choice, in place of the one it is given here. The name of another function or
 * period is not theirs either: a saved question keeps its names when its choices change.
 */
export function isWritten(choice: BuilderMeasure | BuilderBreakdown): boolean {
  return !ownNames(choice).some((name) => {
    const root = uniqueName(name, []);
    return choice.as === root || (choice.as.startsWith(`${root}_`) && /^\d+$/.test(choice.as.slice(root.length + 1)));
  });
}

/**
 * What a choice is saved under: what somebody typed, or else the name that goes with it. The names a saved question
 * opened with stay while its choices change, since alerts and links outside it may go by them.
 */
export function nameToSave(typed: string, initial: BuilderMeasure | BuilderBreakdown, byDefault: string, kept: readonly string[] = []): string {
  if (typed !== '') return typed;
  return kept.includes(initial.as) && !isWritten(initial) ? initial.as : byDefault;
}
