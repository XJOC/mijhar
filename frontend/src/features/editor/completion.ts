import type { SQLNamespace } from '@codemirror/lang-sql';

import type { Schema } from '../../api/types';

/** Characters of a name being typed after `{{`; the template trims spaces around it. */
const NAME_CHAR = /[^{}\s]/;

export interface VariableCompletion {
  /** Where the typed part of the name starts, as an offset into `before`. */
  from: number;
  /** The filter names that start with the typed part, in the dashboard's order. */
  names: string[];
}

/**
 * Filter names to offer when the text before the cursor ends inside an open
 * `{{`, such as `WHERE city = {{ ci`. `before` is the line up to the cursor.
 * Null when the cursor is not inside an unclosed `{{` on this line.
 */
export function variableCompletion(before: string, names: readonly string[]): VariableCompletion | null {
  let from = before.length;
  while (from > 0 && NAME_CHAR.test(before.charAt(from - 1))) {
    from -= 1;
  }
  let open = from;
  while (open > 0 && before.charAt(open - 1) === ' ') {
    open -= 1;
  }
  if (!before.slice(0, open).endsWith('{{')) {
    return null;
  }
  const typed = before.slice(from);
  return { from, names: names.filter((name) => name.startsWith(typed)) };
}

/**
 * The project's tables and their columns in the shape lang-sql completes
 * from. Each column carries its type as a hint beside the name.
 */
export function schemaNamespace(schema: Schema): SQLNamespace {
  return Object.fromEntries(
    schema.tables.map((table) => [
      table.name,
      table.columns.map((column) => ({ label: column.name, type: 'property', detail: column.type })),
    ]),
  );
}
