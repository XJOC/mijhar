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
  const base = { ...emptyDef(), table: def.table, limit: 10 };
  if (stage === 'source') return base;
  if (typeof stage === 'number') {
    return prune({ ...base, joins: def.joins.slice(0, stage + 1), columns: def.columns.filter((c) => 'table' in c) });
  }
  const rows = { ...base, joins: def.joins, computed: def.computed, columns: def.columns, conditions: def.conditions };
  return stage === 'filter' ? rows : { ...rows, measures: def.measures, breakdowns: def.breakdowns };
}

export function joinCounts(def: BuilderDef, index: number) {
  const joins = def.joins.slice(0, index);
  const before: BuilderDef = { ...emptyDef(), table: def.table, joins, measures: [{ fn: 'count', as: 'n' }] };
  const join = def.joins[index];
  if (!join) throw new Error('missing join');
  const left: BuilderJoin = { ...join, kind: 'left' };
  const all: BuilderDef = {
    ...before, joins: [...joins, left],
    computed: [{ name: 'matched', type: 'number', expr: `${quoteName(join.table)}.${quoteName(join.ref_column)} IS NOT NULL` }],
    measures: [...before.measures, { fn: 'sum', as: 'hits', column: { computed: 'matched' } }],
  };
  const misses: BuilderDef = { ...all, computed: [], measures: [], limit: 10,
    conditions: [{ op: 'null', column: { table: join.table, name: join.ref_column } }] };
  return { before, all, misses };
}

export async function runStage(env: BuilderEnv, builder: BuilderDef): Promise<QueryResult> {
  const body = toPreviewBody({ builder }, env.filters, env.values ?? {});
  const result = await apiSend<QueryResult>('POST', `/projects/${String(env.projectId)}/preview-sql`, body);
  if (!result) throw new Error('missing result');
  return result;
}
