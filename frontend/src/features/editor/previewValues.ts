import type { PreviewSqlBody } from '../../api/types';
import type { ValueList, ValueOption } from '../dashboards/valueList';

/** The preview table shows this many values, then counts the rest. */
export const PREVIEW_ROWS = 8;

/** A values query cannot use dashboard filters, so the preview sends none and no values for them. */
export function previewBody(sql: string): PreviewSqlBody {
  return { sql, filters: [], values: {} };
}

/** Which column the cards receive and which the viewer reads; null when the count is not 1 or 2. */
export function columnRoles(columns: readonly string[]): { sent: string; shown: string | null } | null {
  const [sent, shown] = columns;
  if (sent === undefined || columns.length > 2) {
    return null;
  }
  return { sent, shown: shown ?? null };
}

/** The first rows of the values table and how many more the list holds. */
export function previewRows(list: ValueList): { shown: ValueOption[]; rest: number } {
  return { shown: list.options.slice(0, PREVIEW_ROWS), rest: Math.max(0, list.options.length - PREVIEW_ROWS) };
}
