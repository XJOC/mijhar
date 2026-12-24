import type { Cell, QueryResult } from '../../api/types';
import type { MessageKey } from '../../i18n';

/** The server cuts a values query at this many rows; a longer preview is cut the same way. */
export const VALUE_LIST_LIMIT = 1000;

export interface ValueOption {
  /** What the link and the cards carry. */
  value: string;
  /** What the viewer reads; the value itself for a one-column list. */
  label: string;
}

export interface ValueList {
  options: ValueOption[];
  /** The query had two columns, so labels may differ from values. */
  labelled: boolean;
  /** The list holds the first values only: the server cut it, or it was longer than the limit. */
  truncated: boolean;
}

export type ValueListRead = { ok: true; list: ValueList } | { ok: false; problem: MessageKey };

/** Even the visible rows have no membership proof when the server cuts the list. */
export class LinkedListTruncatedError extends Error {}

function validColumns(result: QueryResult): boolean {
  return Array.isArray(result.columns) && (result.columns.length === 1 || result.columns.length === 2);
}

/** Check the wire result before React Query caches it, including rows that would be deduplicated. */
export function checkLinkedList(result: QueryResult): void {
  if (!validColumns(result) || !Array.isArray(result.rows) || typeof result.truncated !== 'boolean') {
    throw new Error('Invalid linked filter list');
  }
  if (result.truncated || result.rows.length > VALUE_LIST_LIMIT) {
    throw new LinkedListTruncatedError('Incomplete linked filter list');
  }
  for (const row of result.rows) {
    if (!Array.isArray(row) || row.length !== result.columns.length || row.some((cell) => cell !== null && typeof cell !== 'string')) {
      throw new Error('Invalid linked filter row');
    }
  }
}

/** Every value travels as text; MySQL stores a boolean as 1 or 0, which is what a filter compares with. */
function cellText(cell: Cell | undefined): string | null {
  if (cell === null || cell === undefined) {
    return null;
  }
  if (typeof cell === 'boolean') {
    return cell ? '1' : '0';
  }
  return String(cell);
}

/**
 * Reads a run-shaped reply as a list (PROJECT_PLAN.md section 8): the first
 * column is the value and the optional second the label. NULL values and
 * repeats are dropped, the first row of a repeat wins, and a blank value is
 * dropped too because the link cannot carry it. Any other column count is a
 * sentence for the viewer, not a list.
 */
export function readValueList(result: QueryResult): ValueListRead {
  if (!validColumns(result)) {
    return { ok: false, problem: 'valuelist.columns' };
  }
  const labelled = result.columns.length === 2;
  const seen = new Set<string>();
  const options: ValueOption[] = [];
  for (const row of result.rows) {
    const value = cellText(row[0]);
    if (value === null || value.trim() === '' || seen.has(value)) {
      continue;
    }
    if (options.length === VALUE_LIST_LIMIT) return { ok: true, list: { options, labelled, truncated: true } };
    seen.add(value);
    options.push({ value, label: (labelled ? cellText(row[1]) : null) ?? value });
  }
  return { ok: true, list: { options, labelled, truncated: result.truncated } };
}
