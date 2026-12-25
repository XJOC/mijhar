import type { BuilderDef, ColumnRef, ProjectLabels } from '../../api/builder';
import type { Schema, SchemaTable } from '../../api/types';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { foldName, searchWords } from '../find/matching';
import { isComputedRef } from './refs';

/** What to show for a table or column: the admin's name with the original beside it, or the original alone. */
export interface DisplayName {
  text: string;
  /** The original name to show beside `text` in mono, or null when `text` is the original. */
  original: string | null;
}

/** The one place that picks between a written name and the original. */
export function displayName(label: string | null | undefined, original: string): DisplayName {
  if (label === null || label === undefined || label === '') {
    return { text: original, original: null };
  }
  return { text: label, original };
}

interface TableEntry {
  label: string | null;
  columns: Map<string, string>;
}

/** Names by table and column, keeping only those the schema still has. */
export type LabelIndex = Map<string, TableEntry>;

/**
 * A key is named once, in its own table, and a column that points at it reads by that name. Two columns that point at one
 * key would read alike, so they keep their own names, and so does one whose borrowed name is taken in its table.
 */
function nameLinks(table: SchemaTable, index: LabelIndex): void {
  const { label, columns } = index.get(table.name) ?? { label: null, columns: new Map<string, string>() };
  const taken = new Set(columns.values());
  const links = table.relations
    .filter((link) => link.ref_table !== table.name && !columns.has(link.column))
    .map((link) => ({ column: link.column, name: columnLabel(index, link.ref_table, link.ref_column) }));
  const own = links.flatMap(({ column, name }): [string, string][] =>
    name === null || taken.has(name) || links.some((other) => other.column !== column && other.name === name) ? [] : [[column, name]]);
  if (own.length > 0) {
    index.set(table.name, { label, columns: new Map([...columns, ...own]) });
  }
}

export function buildLabelIndex(labels: ProjectLabels | undefined, schema: Schema): LabelIndex {
  const index: LabelIndex = new Map();
  for (const entry of labels?.tables ?? []) {
    const table = schema.tables.find((t) => t.name === entry.name);
    if (table === undefined) {
      continue;
    }
    const known = new Set(table.columns.map((column) => column.name));
    const columns = new Map(entry.columns.filter((c) => known.has(c.name)).map((c) => [c.name, c.label]));
    index.set(entry.name, { label: entry.label, columns });
  }
  for (const table of schema.tables) {
    nameLinks(table, index);
  }
  return index;
}

export function tableLabel(index: LabelIndex, table: string): string | null {
  return index.get(table)?.label ?? null;
}

export function columnLabel(index: LabelIndex, table: string, column: string): string | null {
  return index.get(table)?.columns.get(column) ?? null;
}

/** A column by the name a person reads: the admin's, or its own. */
export function columnWords(ref: ColumnRef, labels: LabelIndex): string {
  return isComputedRef(ref) ? ref.computed : (columnLabel(labels, ref.table, ref.name) ?? ref.name);
}

/** The same as plain text in a list that mixes tables: "المبلغ" of the question's own, "العملاء: المدينة" of another. */
export function refWords(ref: ColumnRef, def: BuilderDef, labels: LabelIndex): string {
  const own = columnWords(ref, labels);
  return isComputedRef(ref) || ref.table === def.table ? own : `${tableLabel(labels, ref.table) ?? ref.table}: ${own}`;
}

/** Whether typed text finds a thing by any one of its names, the admin's or the raw one, however their letters are written. */
export function nameSearch(text: string): (...names: (string | null)[]) => boolean {
  const words = searchWords(text);
  return (...names) => names.some((name) => name !== null && words.every((word) => foldName(name).includes(word)));
}

/** How much a table holds. The database only estimates a long one, and does not count a view. */
export function rowsHeld(rows: number | null): string {
  if (rows === null) return t('builder.view');
  const words = plural('table.rows', rows, formatNumber(rows));
  return rows > 2 ? t('shelf.about_rows').replace('{rows}', words) : words;
}
