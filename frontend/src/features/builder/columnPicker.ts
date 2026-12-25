import type { BuilderDef, BuilderJoin, ColumnMeasure, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { isKey } from './columnActions';
import { allowsColumn, columnInfo, infoOfType, type ColumnInfo, type ColumnPurpose } from './columnInfo';
import { suggestJoins } from './joinSuggestions';
import { columnWords, nameSearch, tableLabel, type LabelIndex } from './labels';

export interface PickColumn {
  ref: ColumnRef;
  name: string;
  info: ColumnInfo;
}

/** `base` and `joined` are in the question, `related` is reached by a foreign key and not joined yet. */
export interface PickGroup {
  role: 'base' | 'joined' | 'computed' | 'related';
  /** null for the computed columns. */
  table: string | null;
  /** The join that picking a column of a `related` group adds. */
  join: BuilderJoin | null;
  columns: PickColumn[];
}

function tableColumns(schema: Schema, table: string, keep: (info: ColumnInfo, key: boolean) => boolean): PickColumn[] {
  const found = schema.tables.find((t) => t.name === table);
  return (found?.columns ?? [])
    .map((column) => ({ ref: { table, name: column.name }, name: column.name, info: infoOfType(column.type) }))
    .filter((column) => keep(column.info, isKey(schema, column.ref)));
}

/** The groups the column picker shows, in order: the base table, each joined table, computed columns, related tables. */
export function pickGroups(def: BuilderDef, schema: Schema, purpose: ColumnPurpose, fn?: ColumnMeasure['fn']): PickGroup[] {
  // A key is a name written in digits: it can be counted, and adding it up says nothing.
  const keep = (info: ColumnInfo, key = false): boolean => allowsColumn(purpose, info, fn) && !(purpose === 'measure' && key && fn !== 'distinct');
  const groups: PickGroup[] = [def.table, ...def.joins.map((j) => j.table)].map((table, index) => ({
    role: index === 0 ? 'base' : 'joined',
    table,
    join: null,
    columns: tableColumns(schema, table, keep),
  }));
  groups.push({
    role: 'computed',
    table: null,
    join: null,
    columns: def.computed
      .map((c) => ({ ref: { computed: c.name }, name: c.name, info: columnInfo(def, schema, { computed: c.name }) }))
      .flatMap((c) => (c.info !== null && keep(c.info) ? [{ ...c, info: c.info }] : [])),
  });
  for (const { join } of suggestJoins(def, schema)) {
    groups.push({ role: 'related', table: join.table, join, columns: tableColumns(schema, join.table, keep) });
  }
  return groups.filter((group) => group.columns.length > 0);
}

/** A key stands for a row of another table and is rarely what anyone looks for, so it comes after what says something. */
export function keysLast(columns: readonly PickColumn[], schema: Schema): PickColumn[] {
  return [...columns].sort((a, b) => Number(isKey(schema, a.ref)) - Number(isKey(schema, b.ref)));
}

/** The groups with only the columns the text finds, by either of their names. Another table's own name finds all of it. */
export function searchGroups(groups: PickGroup[], text: string, labels: LabelIndex): PickGroup[] {
  const found = nameSearch(text);
  return groups
    .map((group) => {
      const whole = group.table !== null && group.role !== 'base' && found(group.table, tableLabel(labels, group.table));
      return whole ? group : { ...group, columns: group.columns.filter(({ ref, name }) => found(name, columnWords(ref, labels))) };
    })
    .filter((group) => group.columns.length > 0);
}
