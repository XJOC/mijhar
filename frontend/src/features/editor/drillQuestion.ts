import type { Bucket, BuilderCondition, BuilderDef, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { columnInfo } from '../builder/columnInfo';
import { hasSummary, saveBreakdown, saveCondition, saveMeasure, uniqueName } from '../builder/defOps';
import { validateBuilderDef } from '../builder/validate';

function endOfBucket(value: string, bucket: Bucket): string | null {
  const end = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(end.valueOf())) return null;
  if (bucket === 'week') end.setUTCDate(end.getUTCDate() + 7);
  else end.setUTCMonth(end.getUTCMonth() + (bucket === 'year' ? 12 : bucket === 'quarter' ? 3 : 1));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

function condition(def: BuilderDef, schema: Schema, value: string): BuilderCondition | null {
  const group = def.breakdowns[0];
  if (!group) return null;
  const { column, bucket } = group;
  const kind = columnInfo(def, schema, column)?.kind;
  if (bucket && bucket !== 'day') {
    const end = endOfBucket(value, bucket);
    return end ? { column, op: 'between', values: [value, end] } : null;
  }
  if (kind === 'date') return { column, op: 'on', values: [value] };
  if (kind === 'text' || kind === 'number') return { column, op: kind === 'number' ? 'eq' : 'is', values: [value] };
  return null;
}

/** A subtotal has a different grain and order than the rows composing it. */
export function drillQuestion(def: BuilderDef, schema: Schema, name: string, value: string): BuilderDef | null {
  if (def.breakdowns.length !== 1 || def.breakdowns[0]?.as !== name) return null;
  const selected = condition(def, schema, value);
  if (!selected) return null;
  const detail: BuilderDef = { ...def, conditions: [...def.conditions, selected], measures: [], breakdowns: [], sort: [], limit: null };
  return validateBuilderDef(detail).length ? null : detail;
}

/** A header can have an alias. Only use a unique reference from the current row projection. */
export function textColumn(def: BuilderDef, schema: Schema, name: string): ColumnRef | null {
  if (hasSummary(def)) return null;
  const selected = def.columns.filter((ref) => ('computed' in ref ? ref.computed : ref.name) === name);
  const ref = def.columns.length ? selected[0] : { table: def.table, name };
  if (!ref || selected.length > 1 || columnInfo(def, schema, ref)?.kind !== 'text') return null;
  return ref;
}

export function cellChoices(def: BuilderDef, column: ColumnRef, raw: string) {
  const filter = saveCondition(def, null, { column, op: 'is', values: [raw] });
  const as = uniqueName('row_count', ['computed' in column ? column.computed : column.name]);
  const count = saveMeasure(def, null, { fn: 'count', as });
  const group = saveBreakdown(count, null, { column, bucket: null, as: 'computed' in column ? column.computed : column.name });
  return {
    filter: validateBuilderDef(filter).length ? null : filter,
    group: validateBuilderDef(group).length ? null : group,
  };
}
