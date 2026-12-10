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

function isCapped(def: BuilderDef): boolean {
  return def.measures.length + def.breakdowns.length === 0 && (def.limit === null || def.limit > PREVIEW_ROWS);
}

/** The question as the preview asks it: one with no summary shows its first rows only. */
export function previewQuestion(def: BuilderDef): BuilderDef {
  return isCapped(def) ? { ...def, limit: PREVIEW_ROWS } : def;
}

/** The text the preview runs. Only this text gets the cap: the saved SQL is the question's own. */
export function previewText(def: BuilderDef): PreviewText {
  return { sql: generateSql(previewQuestion(def)).sql, capped: isCapped(def) };
}

/** The distinct values of one column of a table, to pick from when writing a text condition. */
export function valueSuggestionSql(column: TableColumnRef): string {
  const table = quoteName(column.table);
  const name = `${table}.${quoteName(column.name)}`;
  return `SELECT DISTINCT ${name} FROM ${table} WHERE ${name} IS NOT NULL ORDER BY 1 LIMIT ${String(VALUE_SUGGESTION_LIMIT)}`;
}

/** The same values asked as a question, for someone who may not send SQL: a breakdown by the column. */
export function valueSuggestionQuestion(column: TableColumnRef): BuilderDef {
  return {
    version: 1,
    table: column.table,
    joins: [],
    computed: [],
    conditions: [{ column, op: 'not_null' }],
    measures: [],
    breakdowns: [{ column, bucket: null, as: column.name }],
    columns: [],
    sort: [{ by: { result: column.name }, dir: 'asc' }],
    limit: VALUE_SUGGESTION_LIMIT,
  };
}
