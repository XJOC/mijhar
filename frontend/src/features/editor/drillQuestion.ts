import type { Bucket, BuilderCondition, BuilderDef, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { columnInfo } from '../builder/columnInfo';
import { hasSummary, saveBreakdown, saveCondition, saveMeasure, uniqueName } from '../builder/defOps';
import { rowsOf } from '../builder/starters';
import { validateBuilderDef } from '../builder/validate';

function endOfBucket(value: string, bucket: Bucket): string | null {
  const end = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(end.valueOf())) return null;
  if (bucket === 'week') end.setUTCDate(end.getUTCDate() + 7);
  else end.setUTCMonth(end.getUTCMonth() + (bucket === 'year' ? 12 : bucket === 'quarter' ? 3 : 1));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

function shiftDay(value: string, days: number) {
  const date = new Date(value + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return Number.isFinite(date.valueOf()) ? date.toISOString().slice(0, 10) : '';
}

function conditions(def: BuilderDef, schema: Schema, value: string): BuilderCondition[] {
  const group = def.breakdowns[0];
  if (!group) return [];
  const { column, bucket } = group;
  const kind = columnInfo(def, schema, column)?.kind;
  const desc = def.sort.some(({ by, dir }) => 'result' in by && by.result === group.as && dir === 'desc');
  if (kind === 'date') {
    const start = value.slice(0, 10);
    const end = bucket && bucket !== 'day' ? endOfBucket(start, bucket) : start;
    if (!end) return [];
    if (def.running) return [{ column, op: desc ? 'after' : 'before', values: [desc ? shiftDay(start, -1) : shiftDay(end, 1)] }];
    return start === end ? [{ column, op: 'on', values: [start] }] : [{ column, op: 'between', values: [start, end] }];
  }
  if (kind === 'number' && def.bin_width) {
    const low = Number(value);
    const high = low + def.bin_width;
    if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high)) return [];
    const bounds: BuilderCondition[] = [
      { column, op: 'gte', values: [String(low)] },
      { column, op: 'lt', values: [String(high)] },
    ];
    return def.running ? (desc ? bounds.slice(0, 1) : bounds.slice(1)) : bounds;
  }
  if (kind === 'number' && def.running) return [{ column, op: desc ? 'gte' : 'lte', values: [value] }];
  if (kind === 'text' || kind === 'number') return [{ column, op: kind === 'number' ? 'eq' : 'is', values: [value] }];
  return [];
}

/** The rows a mark was made of, in the order a question opens a table in: a subtotal's own says nothing about them. */
export function drillQuestion(def: BuilderDef, schema: Schema, name: string, value: string): BuilderDef | null {
  if (def.breakdowns.length !== 1 || def.breakdowns[0]?.as !== name) return null;
  const selected = conditions(def, schema, value);
  if (!selected.length) return null;
  const detail: BuilderDef = { ...def, conditions: [...def.conditions, ...selected], measures: [], breakdowns: [], sort: rowsOf(def.table, schema).sort, limit: null };
  delete detail.running;
  delete detail.bin_width;
  return validateBuilderDef(detail).length ? null : detail;
}

/** The column behind a name over plain rows. A name two columns share points at neither. */
export function rowColumn(def: BuilderDef, schema: Schema, name: string): ColumnRef | null {
  if (hasSummary(def)) return null;
  const selected = def.columns.filter((ref) => ('computed' in ref ? ref.computed : ref.name) === name);
  const ref = def.columns.length ? selected[0] : { table: def.table, name };
  return !ref || selected.length > 1 || columnInfo(def, schema, ref) === null ? null : ref;
}

export function textColumn(def: BuilderDef, schema: Schema, name: string): ColumnRef | null {
  const ref = rowColumn(def, schema, name);
  return ref !== null && columnInfo(def, schema, ref)?.kind === 'text' ? ref : null;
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
