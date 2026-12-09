import type { BuilderDef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { questionTables } from './validateRefs';

/** Above this many rows in the question's tables, together, the preview waits for "تشغيل". */
export const AUTO_PREVIEW_MAX_ROWS = 1_000_000;

/** How long the builder waits after the last confirmed change before it runs the preview. */
export const AUTO_PREVIEW_DELAY_MS = 400;

export type AutoPreview =
  | { auto: true }
  /** `large`: over the limit. `view`: a table with no estimate. `missing`: a table the schema no longer has. */
  | { auto: false; reason: 'large' | 'view' | 'missing' };

/** Whether the preview may run by itself, from the schema's estimates of the question's tables. */
export function autoPreview(def: BuilderDef, schema: Schema): AutoPreview {
  let total = 0;
  let view = false;
  for (const name of questionTables(def)) {
    const table = schema.tables.find((t) => t.name === name);
    if (table === undefined) {
      return { auto: false, reason: 'missing' };
    }
    if (table.approx_rows === null) {
      view = true;
    } else {
      total += table.approx_rows;
    }
  }
  if (view) {
    return { auto: false, reason: 'view' };
  }
  return total > AUTO_PREVIEW_MAX_ROWS ? { auto: false, reason: 'large' } : { auto: true };
}

/** A text equal to the last successful preview costs the database a query for nothing. */
export function shouldSendPreview(sql: string, lastSuccessful: string | null): boolean {
  return sql !== lastSuccessful;
}
