import type { BuilderDef, BuilderJoin, ColumnMeasure, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { allowsColumn, columnInfo, infoOfType, type ColumnInfo, type ColumnPurpose } from './columnInfo';
import { suggestJoins } from './joinSuggestions';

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
  /** For a `related` group: the key it is reached by, such as `coupon_id` or `order_items.order_id`. */
  via: string | null;
  columns: PickColumn[];
}

function tableColumns(schema: Schema, table: string, keep: (info: ColumnInfo) => boolean): PickColumn[] {
  const found = schema.tables.find((t) => t.name === table);
  return (found?.columns ?? [])
    .map((column) => ({ ref: { table, name: column.name }, name: column.name, info: infoOfType(column.type) }))
    .filter((column) => keep(column.info));
}

/** The groups the column picker shows, in order: the base table, each joined table, computed columns, related tables. */
export function pickGroups(def: BuilderDef, schema: Schema, purpose: ColumnPurpose, fn?: ColumnMeasure['fn']): PickGroup[] {
  const keep = (info: ColumnInfo): boolean => allowsColumn(purpose, info, fn);
  const groups: PickGroup[] = [def.table, ...def.joins.map((j) => j.table)].map((table, index) => ({
    role: index === 0 ? 'base' : 'joined',
    table,
    join: null,
    via: null,
    columns: tableColumns(schema, table, keep),
  }));
  groups.push({
    role: 'computed',
    table: null,
    join: null,
    via: null,
    columns: def.computed
      .map((c) => ({ ref: { computed: c.name }, name: c.name, info: columnInfo(def, schema, { computed: c.name }) }))
      .flatMap((c) => (c.info !== null && keep(c.info) ? [{ ...c, info: c.info }] : [])),
  });
  for (const suggestion of suggestJoins(def, schema)) {
    const { join } = suggestion;
    groups.push({
      role: 'related',
      table: join.table,
      join,
      via: suggestion.direction === 'many_to_one' ? join.column : `${join.table}.${join.ref_column}`,
      columns: tableColumns(schema, join.table, keep),
    });
  }
  return groups.filter((group) => group.columns.length > 0);
}

/** The groups with only the columns whose name holds the typed text, ignoring case. */
export function searchGroups(groups: PickGroup[], text: string): PickGroup[] {
  const needle = text.trim().toLocaleLowerCase();
  if (needle === '') {
    return groups;
  }
  return groups
    .map((group) => ({ ...group, columns: group.columns.filter((c) => c.name.toLocaleLowerCase().includes(needle)) }))
    .filter((group) => group.columns.length > 0);
}
