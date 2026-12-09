import type { TableLabelsInput } from '../../api/builder';
import { columnLabel, tableLabel, type LabelIndex } from '../builder/labels';

/** The server's limit on a name, after trimming (PROJECT_PLAN, 2.23). */
export const LABEL_MAX_CHARS = 60;

/** What the fields hold: the table's name and one name per column, empty when there is none. */
export interface LabelDraft {
  table: string;
  columns: Record<string, string>;
}

export function initialDraft(index: LabelIndex, table: string, columnNames: string[]): LabelDraft {
  return {
    table: tableLabel(index, table) ?? '',
    columns: Object.fromEntries(columnNames.map((name) => [name, columnLabel(index, table, name) ?? ''])),
  };
}

/** The body of the save: trimmed, with the empty names left out, since a name that is not sent is deleted. */
export function draftToInput(draft: LabelDraft, columnNames: string[]): TableLabelsInput {
  const columns = columnNames
    .map((name) => ({ name, label: (draft.columns[name] ?? '').trim() }))
    .filter((column) => column.label !== '');
  const label = draft.table.trim();
  return { label: label === '' ? null : label, columns };
}

export function isDirty(draft: LabelDraft, start: LabelDraft, columnNames: string[]): boolean {
  return JSON.stringify(draftToInput(draft, columnNames)) !== JSON.stringify(draftToInput(start, columnNames));
}
