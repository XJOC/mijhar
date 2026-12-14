import type { BuilderDef, BuilderJoin } from '../../api/builder';
import { apiSend } from '../../api/client';
import type { QueryResult } from '../../api/types';
import { toPreviewBody } from '../editor/previewInput';
import type { BuilderEnv } from './BuilderContext';
import { emptyDef, prune } from './defOps';
import { quoteName } from './sqlText';

export type Stage = 'source' | 'filter' | 'summary' | number;

/** Stop before the later steps. The row sample never replaces the editor's full preview. */
export function stageQuery(def: BuilderDef, stage: Stage): BuilderDef {
  const base = { ...emptyDef(), ...(def.source && { source: def.source }), table: def.table, limit: 10 };
  if (stage === 'source') return base;
  if (typeof stage === 'number') {
    return prune({ ...base, joins: def.joins.slice(0, stage + 1), columns: def.columns.filter((c) => 'table' in c) });
  }
  const rows = { ...base, joins: def.joins, computed: def.computed, columns: def.columns, conditions: def.conditions, ...(def.any_of && { any_of: def.any_of }) };
  return stage === 'filter' ? rows : { ...def, sort: [], limit: 10 };
}

export function joinCounts(def: BuilderDef, index: number) {
  const joins = def.joins.slice(0, index);
  const prior: BuilderDef = { ...emptyDef(), ...(def.source && { source: def.source }), table: def.table, joins, measures: [{ fn: 'count', as: 'n' }] };
  const join = def.joins[index];
  if (!join) throw new Error('missing join');
  const right = join.kind === 'right_outer';
  const before: BuilderDef = right ? { ...emptyDef(), table: join.table, measures: prior.measures } : prior;
  const kept: BuilderJoin = { ...join, kind: right ? 'right_outer' : 'left' };
  const other = right ? { table: join.from, name: join.column } : { table: join.table, name: join.ref_column };
  const all: BuilderDef = {
    ...prior, joins: [...joins, kept],
    computed: [{ name: 'matched', type: 'number', expr: `${quoteName(other.table)}.${quoteName(other.name)} IS NOT NULL` }],
    measures: [...prior.measures, { fn: 'sum', as: 'hits', column: { computed: 'matched' } }],
  };
  const misses: BuilderDef = { ...all, computed: [], measures: [], limit: 10,
    columns: right ? [{ table: join.table, name: join.ref_column }] : [],
    conditions: [{ op: 'null', column: other }] };
  return { before, all, misses };
}

export async function runStage(env: BuilderEnv, builder: BuilderDef): Promise<QueryResult> {
  const body = toPreviewBody({ builder }, env.filters, env.values ?? {});
  const result = await apiSend<QueryResult>('POST', `/projects/${String(env.projectId)}/preview-sql`, body);
  if (!result) throw new Error('missing result');
  return result;
}
