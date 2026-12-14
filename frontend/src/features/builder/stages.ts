import type { BuilderDef, ColumnRef } from '../../api/builder';
import type { Question } from '../../api/questionTypes';
import type { Schema, SchemaColumn } from '../../api/types';
import { emptyDef, hasSummary } from './defOps';
import { isComputedRef } from './refs';
import { validateBuilderDef } from './validate';

export function depth(def: BuilderDef): number {
  let count = 1;
  for (let current = def.source; current; current = current.source) count++;
  return count;
}

function columnType(def: BuilderDef, schema: Schema, ref: ColumnRef) {
  if (!isComputedRef(ref)) {
    const table = schema.tables.find((item) => item.name === ref.table);
    return table?.columns.find((item) => item.name === ref.name)?.type ?? '';
  }
  const type = def.computed.find((item) => item.name === ref.computed)?.type;
  return type === 'text' ? 'varchar' : type === 'date' ? 'date' : 'decimal';
}

function output(def: BuilderDef, schema: Schema): SchemaColumn[] {
  const field = (name: string, type: string) => ({ name, type, primary_key: false });
  if (hasSummary(def)) {
    const groups = def.breakdowns.map((b) => field(b.as, b.bucket ? 'date' : columnType(def, schema, b.column)));
    const measures = def.measures.map((m) => field(m.as,
      m.fn === 'max' || m.fn === 'min' ? columnType(def, schema, m.column) : 'decimal'));
    return [...groups, ...measures];
  }
  if (def.columns.length) {
    return def.columns.map((ref) => field(isComputedRef(ref) ? ref.computed : ref.name, columnType(def, schema, ref)));
  }
  const base = schema.tables.find((item) => item.name === def.table);
  return base?.columns.map(({ name, type }) => field(name, type)) ?? [];
}

/** Only the most recent output is in scope. Keep all real tables available for joins. */
export function stageSchema(def: BuilderDef, schema: Schema): Schema {
  if (!def.source) return schema;
  const inner = stageSchema(def.source, schema);
  const columns = output(def.source, inner);
  const tables = [def.source.table, ...def.source.joins.map((join) => join.table)];
  const estimates = tables.map((name) => inner.tables.find((t) => t.name === name)?.approx_rows);
  const rows = estimates.reduce<number>((total, value) => total + (value ?? 0), 0);
  const source = { name: def.table, columns, approx_rows: estimates.some((v) => v == null) ? null : rows, relations: [] };
  return { tables: [source, ...schema.tables.filter((table) => table.name !== def.table)] };
}

export function nextStage(def: BuilderDef, schema: Schema): BuilderDef | null {
  if (!def.table || depth(def) >= 5) return null;
  let index = depth(def);
  while (schema.tables.some((item) => item.name === `step_${String(index)}`)) index++;
  const next = { ...emptyDef(), table: `step_${String(index)}`, source: def };
  if (validateBuilderDef(next).length) return null;
  const fields = stageSchema(next, schema).tables[0]?.columns ?? [];
  const names = new Set(fields.map(({ name }) => name.toLowerCase()));
  return fields.length && names.size === fields.length && fields.every((field) => field.type) ? next : null;
}

/** A copied definition cannot depend on a filter belonging to the other question. */
export function savedSource(question: Pick<Question, 'can_build' | 'project_id' | 'builder'>, projectId: number, schema: Schema): BuilderDef | null {
  const def = question.builder;
  if (!question.can_build || question.project_id !== projectId || !def) return null;
  for (let current: BuilderDef | undefined = def; current; current = current.source) {
    if (current.conditions.some((condition) => condition.op.startsWith('filter'))) return null;
  }
  return nextStage(def, schema);
}
