import type { BuilderDef, TableColumnRef } from '../../api/builder';
import { generateSql } from './generate';
import { quoteName } from './sqlText';

/** Rows shown by the preview of a question without a summary. */
export const PREVIEW_ROWS = 100;

/** The most values the "القيم الموجودة" button asks for. */
export const VALUE_SUGGESTION_LIMIT = 200;

export interface PreviewText {
  sql: string;
  /** True when the preview shows fewer rows than the question would: the card says "أول 100 صف". */
  capped: boolean;
}

/** The text the preview runs. Only this text gets the cap: the saved SQL is the question's own. */
export function previewText(def: BuilderDef): PreviewText {
  const rows = def.measures.length + def.breakdowns.length === 0;
  const capped = rows && (def.limit === null || def.limit > PREVIEW_ROWS);
  const limit = capped ? PREVIEW_ROWS : def.limit;
  return { sql: generateSql({ ...def, limit }).sql, capped };
}

/** The distinct values of one column of a table, to pick from when writing a text condition. */
export function valueSuggestionSql(column: TableColumnRef): string {
  const table = quoteName(column.table);
  const name = `${table}.${quoteName(column.name)}`;
  return `SELECT DISTINCT ${name} FROM ${table} WHERE ${name} IS NOT NULL ORDER BY 1 LIMIT ${String(VALUE_SUGGESTION_LIMIT)}`;
}
