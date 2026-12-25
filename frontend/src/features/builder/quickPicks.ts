import type { BuilderBreakdown, BuilderCondition, BuilderDef, BuilderMeasure } from '../../api/builder';
import { applyColumnAction, countRows, type ActionResult } from './columnActions';
import type { BuilderEnv } from './BuilderContext';
import { keysLast, pickGroups, type PickColumn } from './columnPicker';
import { presetCondition } from './conditionModel';
import { saveCondition } from './defOps';
import { columnLabel } from './labels';
import { isTableColumnRef } from './refs';

/** A choice a step offers before anyone looks for one, and the question with it. */
export interface QuickPick<T> {
  item: T;
  def: BuilderDef;
}

const changed = (result: ActionResult): BuilderDef[] => ('def' in result ? [result.def] : []);
const latest = <T>(def: BuilderDef, list: readonly T[]): QuickPick<T>[] => list.slice(-1).map((item) => ({ item, def }));

/** The question's own columns for a step, those somebody named first. */
function ownColumns({ def, schema, labels }: BuilderEnv, purpose: 'measure' | 'breakdown'): PickColumn[] {
  const own = pickGroups(def, schema, purpose).filter((group) => group.role === 'base').flatMap((group) => group.columns);
  const named = ({ ref }: PickColumn) => isTableColumnRef(ref) && columnLabel(labels, ref.table, ref.name) !== null;
  return keysLast([...own].sort((a, b) => Number(named(b)) - Number(named(a))), schema);
}

/** How many there are, and the sum of the first amount. */
export function quickMeasures(env: BuilderEnv): QuickPick<BuilderMeasure>[] {
  const { def, schema } = env;
  const sums = ownColumns(env, 'measure').slice(0, 1).flatMap(({ ref }) => changed(applyColumnAction(def, schema, { ref, join: null }, { zone: 'measure', fn: 'sum' })));
  return [...changed(countRows(def)), ...sums].flatMap((next) => latest(next, next.measures));
}

/** The first date by month, and the first column of words. Free text and keys split into as many parts as there are rows. */
export function quickBreakdowns(env: BuilderEnv): QuickPick<BuilderBreakdown>[] {
  const { def, schema } = env;
  const table = schema.tables.find((item) => item.name === def.table);
  const short = new Set(table?.columns.filter((column) => ['enum', 'varchar', 'char'].includes(column.type.toLowerCase())).map((column) => column.name));
  const own = ownColumns(env, 'breakdown');
  const picks = [...own.filter(({ info }) => info.kind === 'date').slice(0, 1), ...own.filter(({ info, name }) => info.kind === 'text' && short.has(name)).slice(0, 1)];
  return picks
    .flatMap(({ ref }) => changed(applyColumnAction(def, schema, { ref, join: null }, { zone: 'breakdown' })))
    .flatMap((next) => latest(next, next.breakdowns));
}

/** The two periods asked for most, on the first date. */
export function quickConditions(env: BuilderEnv): QuickPick<BuilderCondition>[] {
  const date = ownColumns(env, 'breakdown').find(({ info }) => info.kind === 'date');
  if (date === undefined) return [];
  return (['this_month', 'last_12_months'] as const).map((id) => {
    const item = presetCondition(date.ref, id);
    return { item, def: saveCondition(env.def, null, item) };
  });
}
