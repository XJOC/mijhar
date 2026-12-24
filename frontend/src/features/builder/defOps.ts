import type {
  BuilderBreakdown,
  BuilderCondition,
  BuilderDef,
  BuilderJoin,
  BuilderMeasure,
  BuilderSort,
  ColumnRef,
  ComputedColumn,
} from '../../api/builder';
import { isComputedRef, isResultRef } from './refs';

// Every edit the question steps make is one of these functions, so what a removal takes along with it is
// decided in one place. They never change the definition they are given.

/** A question with no table yet: the builder's first state. The server refuses it, so it is never saved. */
export function emptyDef(): BuilderDef {
  return {
    version: 1,
    table: '',
    joins: [],
    computed: [],
    conditions: [],
    measures: [],
    breakdowns: [],
    columns: [],
    sort: [],
    limit: null,
  };
}

export function hasTable(def: BuilderDef): boolean {
  return def.table !== '';
}

export function hasSummary(def: BuilderDef): boolean {
  return def.measures.length + def.breakdowns.length > 0;
}

/** Nothing is chosen beyond the base table and the order of its rows, which every table opens with. */
export function isBare(def: BuilderDef): boolean {
  return def.joins.length + def.computed.length + def.conditions.length + def.measures.length + def.breakdowns.length + def.columns.length === 0 && def.limit === null;
}

/** A different base table starts a new question: the old joins, conditions and columns belong to the old table. */
export function withTable(def: BuilderDef, table: string): BuilderDef {
  return def.table === table ? def : { ...emptyDef(), table };
}

function replaceAt<T>(list: readonly T[], index: number | null, item: T): T[] {
  return index === null ? [...list, item] : list.map((old, position) => (position === index ? item : old));
}

function removeAt<T>(list: readonly T[], index: number): T[] {
  return list.filter((_, position) => position !== index);
}

function refAlive(def: BuilderDef, tables: ReadonlySet<string>, ref: ColumnRef): boolean {
  return isComputedRef(ref) ? def.computed.some((c) => c.name === ref.computed) : tables.has(ref.table);
}

/** The joins that still hang from the base table, in their order; one whose `from` was removed goes too. */
function keptJoins(def: BuilderDef): BuilderJoin[] {
  const tables = new Set([def.table]);
  const kept: BuilderJoin[] = [];
  for (const join of def.joins) {
    if (tables.has(join.from)) {
      tables.add(join.table);
      kept.push(join);
    }
  }
  return kept;
}

/**
 * Drops what no longer has anything to stand on after a removal: choices on a table that left, on a
 * computed column that was removed, sorts by a result that is gone, and the row columns and plain-column
 * sorts that a summary does not allow.
 */
export function prune(def: BuilderDef): BuilderDef {
  const joins = keptJoins(def);
  const tables = new Set([def.table, ...joins.map((join) => join.table)]);
  const base = { ...def, joins };
  const alive = (ref: ColumnRef): boolean => refAlive(base, tables, ref);
  const measures = def.measures.filter((m) => m.fn === 'count' || alive(m.column));
  const breakdowns = def.breakdowns.filter((b) => alive(b.column));
  const summary = measures.length + breakdowns.length > 0;
  const results = new Set([...measures.map((m) => m.as), ...breakdowns.map((b) => b.as)]);
  const sort = def.sort.filter((s) => (isResultRef(s.by) ? results.has(s.by.result) : !summary && alive(s.by)));
  const next: BuilderDef = {
    ...base,
    conditions: def.conditions.filter((c) => alive(c.column)),
    measures,
    breakdowns,
    columns: summary ? [] : def.columns.filter(alive),
    sort,
  };
  if (breakdowns.length !== 1 || breakdowns[0]?.bucket !== null) delete next.bin_width;
  if (breakdowns.length !== 1 || !measures.some((m) => m.fn === 'count' || m.fn === 'sum')) delete next.running;
  return next.any_of ? withAlternatives(next, true) : next;
}

export function withAlternatives(def: BuilderDef, enabled: boolean): BuilderDef {
  const count = def.conditions.filter((c) => !c.op.startsWith('filter')).length;
  const next = { ...def };
  if (enabled && count >= 2) next.any_of = count;
  else delete next.any_of;
  return next;
}

export function saveJoin(def: BuilderDef, index: number | null, join: BuilderJoin): BuilderDef {
  return { ...def, joins: replaceAt(def.joins, index, join) };
}

export function removeJoin(def: BuilderDef, index: number): BuilderDef {
  return prune({ ...def, joins: removeAt(def.joins, index) });
}

export function saveComputed(def: BuilderDef, index: number | null, column: ComputedColumn): BuilderDef {
  const computed = replaceAt(def.computed, index, column);
  const before = index === null ? undefined : def.computed[index]?.name;
  if (!before || before === column.name) return { ...def, computed };
  const rename = (ref: ColumnRef) => isComputedRef(ref) && ref.computed === before ? { computed: column.name } : ref;
  return {
    ...def, computed,
    columns: def.columns.map(rename),
    conditions: def.conditions.map((c) => ({ ...c, column: rename(c.column) })),
    measures: def.measures.map((m) => m.fn === 'count' ? m : { ...m, column: rename(m.column) }),
    breakdowns: def.breakdowns.map((b) => ({ ...b, column: rename(b.column) })),
    sort: def.sort.map((s) => isResultRef(s.by) ? s : { ...s, by: rename(s.by) }),
  };
}

export function removeComputed(def: BuilderDef, index: number): BuilderDef {
  return prune({ ...def, computed: removeAt(def.computed, index) });
}

export function saveCondition(def: BuilderDef, index: number | null, condition: BuilderCondition): BuilderDef {
  return withAlternatives({ ...def, conditions: replaceAt(def.conditions, index, condition) }, !!def.any_of);
}

export function removeCondition(def: BuilderDef, index: number): BuilderDef {
  return withAlternatives({ ...def, conditions: removeAt(def.conditions, index) }, !!def.any_of);
}

/** A result name that changed takes its sorts with it: they follow the new name. */
function renameInSort(sort: BuilderSort[], from: string, to: string): BuilderSort[] {
  return sort.map((s) => (isResultRef(s.by) && s.by.result === from ? { ...s, by: { result: to } } : s));
}

export function saveMeasure(def: BuilderDef, index: number | null, measure: BuilderMeasure): BuilderDef {
  const old = index === null ? undefined : def.measures[index];
  const sort = old === undefined ? def.sort : renameInSort(def.sort, old.as, measure.as);
  return prune({ ...def, measures: replaceAt(def.measures, index, measure), sort });
}

export function removeMeasure(def: BuilderDef, index: number): BuilderDef {
  return prune({ ...def, measures: removeAt(def.measures, index) });
}

/**
 * A new breakdown by a date is the first thing a person wants to read in order, so the first of them
 * brings an ascending sort on it as a visible choice (docs/design/builder.md, Summary).
 */
export function saveBreakdown(def: BuilderDef, index: number | null, breakdown: BuilderBreakdown): BuilderDef {
  const old = index === null ? undefined : def.breakdowns[index];
  let sort = old === undefined ? def.sort : renameInSort(def.sort, old.as, breakdown.as);
  const firstDate = breakdown.bucket !== null && !def.breakdowns.some((b) => b.bucket !== null);
  if (old === undefined && firstDate && sort.length === 0) {
    sort = [{ by: { result: breakdown.as }, dir: 'asc' }];
  }
  return prune({ ...def, breakdowns: replaceAt(def.breakdowns, index, breakdown), sort });
}

/**
 * A first measure split by words comes out alphabetical, where the eye finds no order, so the change that makes
 * that pair brings "the measure, descending" as a visible sort. Only the making of the pair does: a question that
 * already has it, and one whose sort was removed, stay as they are. Dates keep their own order.
 */
export function rankNewPair(before: BuilderDef, next: BuilderDef, isText: (column: ColumnRef) => boolean): BuilderDef {
  const paired = (def: BuilderDef) => def.measures.length > 0 && def.breakdowns.length > 0;
  const [measure] = next.measures;
  const [first] = next.breakdowns;
  if (paired(before) || before.sort.length > 0 || next.sort.length > 0 || !measure || !first) return next;
  if (next.breakdowns.some((b) => b.bucket !== null) || !isText(first.column)) return next;
  return { ...next, sort: [{ by: { result: measure.as }, dir: 'desc' }] };
}

/** How the one breakdown of a question is read: its numbers in ranges, and its sums adding up as they go. */
export type Reading = Pick<BuilderDef, 'bin_width' | 'running'>;

export function withReading(def: BuilderDef, reading: Reading): BuilderDef {
  const next = { ...def };
  delete next.bin_width;
  delete next.running;
  return prune({ ...next, ...reading });
}

export function removeBreakdown(def: BuilderDef, index: number): BuilderDef {
  return prune({ ...def, breakdowns: removeAt(def.breakdowns, index) });
}

export function saveSort(def: BuilderDef, index: number | null, sort: BuilderSort): BuilderDef {
  return { ...def, sort: replaceAt(def.sort, index, sort) };
}

export function removeSort(def: BuilderDef, index: number): BuilderDef {
  return { ...def, sort: removeAt(def.sort, index) };
}

export function setColumns(def: BuilderDef, columns: ColumnRef[]): BuilderDef {
  return { ...def, columns };
}

export function setLimit(def: BuilderDef, limit: number | null): BuilderDef {
  return { ...def, limit };
}

/** Result names the summary already uses, for a default that does not repeat one. */
export function takenResultNames(def: BuilderDef, except: { measure?: number; breakdown?: number } = {}): string[] {
  return [
    ...def.measures.filter((_, i) => i !== except.measure).map((m) => m.as),
    ...def.breakdowns.filter((_, i) => i !== except.breakdown).map((b) => b.as),
  ];
}

/** A name nobody in `taken` has: `base`, then `base_2`, `base_3`. */
export function uniqueName(base: string, taken: readonly string[]): string {
  const root = Array.from(base).slice(0, 56).join('');
  let name = root;
  for (let n = 2; taken.includes(name); n += 1) {
    name = `${root}_${String(n)}`;
  }
  return name;
}
