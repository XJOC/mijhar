import type { ValueOption } from './valueList';
import { searchOptions } from './valueSearch';

/** A long list draws this many rows at most; the search reaches the rest (DESIGN.md, Filter value list). */
export const VISIBLE_ROWS = 100;

export interface ListRow {
  value: string;
  label: string;
  marks: [number, number][];
  /** The single choice's first row, which clears the filter. */
  all?: boolean;
}

interface RowOptions {
  multiple: boolean;
  allLabel: string;
}

/**
 * The rows to draw for the query typed so far, and how many options matched
 * in all. A single choice starts with its "all" row until the viewer searches.
 */
export function buildRows(options: readonly ValueOption[], query: string, shape: RowOptions): { rows: ListRow[]; total: number } {
  const hits = searchOptions(options, query);
  const rows: ListRow[] = hits
    .slice(0, VISIBLE_ROWS)
    .map((hit) => ({ value: hit.option.value, label: hit.option.label, marks: hit.marks }));
  const withAll = !shape.multiple && query.trim() === '';
  return { rows: withAll ? [{ value: '', label: shape.allLabel, marks: [], all: true }, ...rows] : rows, total: hits.length };
}

/** Where the arrow keys move the active row, or null for any other key or an empty list. */
export function cursorAfterKey(key: string, active: number, count: number): number | null {
  if (count === 0) {
    return null;
  }
  if (key === 'ArrowDown') {
    return Math.min(active + 1, count - 1);
  }
  return key === 'ArrowUp' ? Math.max(active - 1, 0) : null;
}
