import type { Bucket, BuilderCondition, BuilderDef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { columnInfo } from '../builder/columnInfo';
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
