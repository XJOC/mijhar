import type { QueryResult } from '../../api/types';

/** The keys of a record. A query may name two columns the same, and the second would hide the first. */
function recordKeys(columns: readonly string[]): string[] {
  const taken = new Set(columns);
  const seen = new Set<string>();
  return columns.map((column) => {
    let key = column;
    for (let n = 2; seen.has(key) || (key !== column && taken.has(key)); n += 1) {
      key = `${column}_${String(n)}`;
    }
    seen.add(key);
    return key;
  });
}

/**
 * The JSON file: an array with an object for each row, one row to a line. Written by hand because an object of
 * the page puts keys such as "2024" first, and the file keeps the query's order.
 */
export function resultToRecords({ columns, rows }: QueryResult): string {
  const keys = recordKeys(columns).map((key) => JSON.stringify(key));
  const lines = rows.map((row) => `{${keys.map((key, index) => `${key}:${JSON.stringify(row[index] ?? null)}`).join(',')}}`);
  return lines.length === 0 ? '[]\n' : `[\n${lines.join(',\n')}\n]\n`;
}
