import type { ProjectLabels } from '../../api/builder';
import type { Schema } from '../../api/types';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';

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
  return index;
}

export function tableLabel(index: LabelIndex, table: string): string | null {
  return index.get(table)?.label ?? null;
}

export function columnLabel(index: LabelIndex, table: string, column: string): string | null {
  return index.get(table)?.columns.get(column) ?? null;
}

/** How much a table holds. The database only estimates a long one, and does not count a view. */
export function rowsHeld(rows: number | null): string {
  if (rows === null) return t('builder.view');
  const words = plural('table.rows', rows, formatNumber(rows));
  return rows > 2 ? t('shelf.about_rows').replace('{rows}', words) : words;
}
