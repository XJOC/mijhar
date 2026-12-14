import { stageSchema } from './stages';
import type { BuilderDef, ColumnRef } from '../../api/builder';
import type { DashboardFilter, Schema } from '../../api/types';
import { filterProblems } from './filterCheck';
import type { SqlSource } from './generate';
import { isComputedRef, isResultRef } from './refs';

/** A part of the saved question that the database or the dashboard no longer has. */
export interface Missing {
  /** The choice in the question, so its pill and its line of SQL are marked together. */
  source: SqlSource;
  what: 'table' | 'column' | 'filter' | 'filter_kind';
  table?: string;
  column?: string;
  filter?: string;
}

function hasColumn(schema: Schema, table: string, column: string): boolean {
  return schema.tables.find((t) => t.name === table)?.columns.some((c) => c.name === column) ?? false;
}

/** Why a column reference does not work now, or null when it does (a computed column is the question's own). */
function refProblem(schema: Schema, ref: ColumnRef): Pick<Missing, 'what' | 'table' | 'column'> | null {
  if (isComputedRef(ref)) {
    return null;
  }
  if (!schema.tables.some((t) => t.name === ref.table)) {
    return { what: 'table', table: ref.table };
  }
  return hasColumn(schema, ref.table, ref.name) ? null : { what: 'column', table: ref.table, column: ref.name };
}

function columnMissing(def: BuilderDef, schema: Schema): Missing[] {
  const found: Missing[] = [];
  const check = (source: SqlSource, ref: ColumnRef): void => {
    const problem = refProblem(schema, ref);
    if (problem !== null) {
      found.push({ source, ...problem });
    }
  };
  if (!schema.tables.some((t) => t.name === def.table)) {
    found.push({ source: { kind: 'table' }, what: 'table', table: def.table });
  }
  def.joins.forEach((join, index) => {
    const source: SqlSource = { kind: 'join', index };
    if (!schema.tables.some((t) => t.name === join.table)) {
      found.push({ source, what: 'table', table: join.table });
    } else if (!hasColumn(schema, join.table, join.ref_column)) {
      found.push({ source, what: 'column', table: join.table, column: join.ref_column });
    } else if (schema.tables.some((t) => t.name === join.from) && !hasColumn(schema, join.from, join.column)) {
      found.push({ source, what: 'column', table: join.from, column: join.column });
    } else {
      for (const pair of join.and ?? []) {
        if (!hasColumn(schema, join.table, pair.ref_column)) found.push({ source, what: 'column', table: join.table, column: pair.ref_column });
        if (!hasColumn(schema, join.from, pair.column)) found.push({ source, what: 'column', table: join.from, column: pair.column });
      }
    }
  });
  def.conditions.forEach((c, index) => check({ kind: 'condition', index }, c.column));
  def.measures.forEach((m, index) => (m.fn === 'count' ? undefined : check({ kind: 'measure', index }, m.column)));
  def.breakdowns.forEach((b, index) => check({ kind: 'breakdown', index }, b.column));
  def.columns.forEach((ref, index) => check({ kind: 'column', index }, ref));
  def.sort.forEach((s, index) => (isResultRef(s.by) ? undefined : check({ kind: 'sort', index }, s.by)));
  return found;
}

/**
 * What stopped working in the saved question: a table or column the schema no longer has, and a dashboard
 * filter that is gone or became a kind the condition cannot read. The server checks neither, since both
 * change after saving (PROJECT_PLAN 2.23), so the editor marks them and holds back the run and the save.
 */
export function findMissing(def: BuilderDef, schema: Schema, filters: readonly Pick<DashboardFilter, 'name' | 'kind'>[]): Missing[] {
  if (def.table === '') {
    return [];
  }
  const fromFilters = filterProblems(def, [...filters]).map(
    (p): Missing => ({ source: { kind: 'condition', index: p.condition }, what: p.problem === 'missing' ? 'filter' : 'filter_kind', filter: p.name }),
  );
  const inner = def.source;
  const base = inner ? { tables: schema.tables.filter((table) => table.name !== def.table) } : schema;
  const prior = inner ? findMissing(inner, stageSchema(inner, base), filters) : [];
  return [...columnMissing(def, schema), ...fromFilters, ...prior.map((issue): Missing => ({ ...issue, source: { kind: 'table' } }))];
}

/** The key that ties a choice to its lines of SQL and its pill. */
export function sourceKey(source: SqlSource): string {
  return 'index' in source ? `${source.kind}:${String(source.index)}` : source.kind;
}
