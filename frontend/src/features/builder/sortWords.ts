import type { BuilderSort, ColumnRef, ResultRef } from '../../api/builder';
import { t, type MessageKey } from '../../i18n';
import type { BuilderEnv } from './BuilderContext';
import { columnInfo } from './columnInfo';
import type { ColumnKind } from './columnKind';
import { pickGroups } from './columnPicker';
import { hasSummary } from './defOps';
import { columnLabel, tableLabel } from './labels';
import { outputs } from './outputNames';
import { isComputedRef, isResultRef } from './refs';

type Direction = BuilderSort['dir'];

/** Something the answer can be put in order by. */
export interface SortTarget {
  key: string;
  by: ResultRef | ColumnRef;
  /** As the question says it. */
  text: string;
  /** What it holds, which decides what "first" means. */
  kind: ColumnKind;
}

const FIRST: Record<ColumnKind, Record<Direction, MessageKey>> = {
  number: { desc: 'builder.first_largest', asc: 'builder.first_smallest' },
  date: { desc: 'builder.first_newest', asc: 'builder.first_oldest' },
  text: { asc: 'builder.first_a', desc: 'builder.first_z' },
  other: { asc: 'builder.sort_asc', desc: 'builder.sort_desc' },
};

/** "الأكبر أولاً", "الأحدث أولاً", "من أ إلى ي": the order as what a reader sees at the top. */
export function firstWord(kind: ColumnKind, dir: Direction): string {
  return t(FIRST[kind][dir]);
}

export function sortKey(by: BuilderSort['by']): string {
  if (isResultRef(by)) return `r:${by.result}`;
  return isComputedRef(by) ? `c:.${by.computed}` : `c:${by.table}.${by.name}`;
}

/** The results of a question that calculates, its numbers first: they are what a top is made of. */
function resultTargets({ def, schema, labels }: BuilderEnv): SortTarget[] {
  const kindOf = (ref: ColumnRef) => columnInfo(def, schema, ref)?.kind ?? 'other';
  const words = outputs(def, { labels, schema });
  const target = (as: string, kind: ColumnKind): SortTarget => ({ key: `r:${as}`, by: { result: as }, text: words.find((o) => o.as === as)?.words ?? as, kind });
  return [
    ...def.measures.map((m) => target(m.as, (m.fn === 'min' || m.fn === 'max') && kindOf(m.column) === 'date' ? 'date' : 'number')),
    ...def.breakdowns.map((b) => target(b.as, b.bucket === null ? kindOf(b.column) : 'date')),
  ];
}

/** What a sort can be by: the results of a question that calculates, or the columns of plain rows. */
export function sortTargets(env: BuilderEnv): SortTarget[] {
  const { def, schema, labels } = env;
  if (hasSummary(def)) return resultTargets(env);
  return pickGroups(def, schema, 'sort')
    .filter((group) => group.role !== 'related')
    .flatMap((group) => group.columns)
    .map(({ ref, name, info }) => {
      const own = isComputedRef(ref) ? name : (columnLabel(labels, ref.table, ref.name) ?? name);
      const table = isComputedRef(ref) || ref.table === def.table ? null : (tableLabel(labels, ref.table) ?? ref.table);
      return { key: sortKey(ref), by: ref, text: table === null ? own : `${table}: ${own}`, kind: info.kind };
    });
}

/** "الأكبر أولاً" alone where nothing else in the answer could be meant, and "المبلغ: الأكبر أولاً" where something could. */
export function sortWords(sort: BuilderSort, targets: readonly SortTarget[]): string {
  const target = targets.find((one) => one.key === sortKey(sort.by));
  if (target === undefined) return isResultRef(sort.by) ? sort.by.result : sortKey(sort.by).slice(2);
  const first = firstWord(target.kind, sort.dir);
  const alone = target.kind !== 'other' && targets.filter((one) => one.kind === target.kind).length === 1;
  return alone ? first : `${target.text}: ${first}`;
}
