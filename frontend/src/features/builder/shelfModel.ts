import type { BuilderDef, ColumnRef } from '../../api/builder';
import type { Schema } from '../../api/types';
import type { ShelfColumn } from './columnActions';
import type { ColumnInfo } from './columnInfo';
import { pickGroups, type PickColumn, type PickGroup } from './columnPicker';
import { columnLabel, tableLabel, type LabelIndex } from './labels';
import { isComputedRef } from './refs';

export interface ShelfItem {
  key: string;
  column: ShelfColumn;
  name: string;
  /** The admin's name, when there is one. */
  label: string | null;
  info: ColumnInfo;
}

export interface Related {
  table: string;
  /** The question's table it hangs from. */
  from: string;
  items: ShelfItem[];
}

export interface ShelfSections {
  base: ShelfItem[];
  /** One entry per join of the question, in its order, even when the database no longer has the table. */
  joins: ShelfItem[][];
  computed: ShelfItem[];
  related: Related[];
}

export function columnKey(ref: ColumnRef): string {
  return isComputedRef(ref) ? `computed:${ref.computed}` : `${ref.table}.${ref.name}`;
}

function item(labels: LabelIndex, group: PickGroup, column: PickColumn): ShelfItem {
  const label = isComputedRef(column.ref) ? null : columnLabel(labels, column.ref.table, column.ref.name);
  return { key: columnKey(column.ref), column: { ref: column.ref, join: group.join }, name: column.name, label, info: column.info };
}

/** Everything the shelf lists, narrowed to the columns whose name or admin name holds the typed text. */
export function shelfSections(def: BuilderDef, schema: Schema, labels: LabelIndex, text: string): ShelfSections {
  const needle = text.trim().toLocaleLowerCase();
  const groups = pickGroups(def, schema, 'column');
  const items = (group: PickGroup | undefined): ShelfItem[] =>
    (group?.columns ?? [])
      .map((column) => item(labels, group as PickGroup, column))
      .filter((found) => needle === '' || `${found.name}\n${found.label ?? ''}`.toLocaleLowerCase().includes(needle));
  return {
    base: items(groups.find((group) => group.role === 'base')),
    joins: def.joins.map((join) => items(groups.find((group) => group.role === 'joined' && group.table === join.table))),
    computed: items(groups.find((group) => group.role === 'computed')),
    related: groups
      .filter((group) => group.role === 'related')
      .map((group) => ({ table: group.table ?? '', from: group.join?.from ?? def.table, items: items(group) }))
      .filter((group) => group.items.length > 0),
  };
}

export function sectionsEmpty(sections: ShelfSections): boolean {
  return sections.base.length + sections.computed.length + sections.related.length + sections.joins.flat().length === 0;
}

/** A table's admin name, or its own. */
export function tableText(labels: LabelIndex, table: string): string {
  return tableLabel(labels, table) ?? table;
}
