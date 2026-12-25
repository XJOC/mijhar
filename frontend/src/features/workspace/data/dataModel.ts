import type { SchemaTable, SourceKind } from '../../../api/types';

const ENGINES: Record<SourceKind, string> = { mysql: 'MySQL', postgres: 'PostgreSQL', sqlite: 'SQLite' };

/** The engine's name from a database's `kind`; the server does not say the version. */
export function engineLabel(kind: SourceKind): string {
  return ENGINES[kind];
}

/**
 * How long a table's rule is, from 0 to 1, on a log scale against the largest
 * table: 58 rows and 588,000 rows read apart at a glance. A table with no
 * rows, or no estimate, has none.
 */
export function ruleLength(rows: number | null, largest: number): number {
  if (rows === null || rows <= 0 || largest <= 0) {
    return 0;
  }
  return Math.min(1, Math.log10(rows + 1) / Math.log10(largest + 1));
}

/** The largest row estimate among the tables; 0 when none has one. */
export function mostRows(tables: readonly SchemaTable[]): number {
  return tables.reduce((most, table) => Math.max(most, table.approx_rows ?? 0), 0);
}

export function byName(tables: readonly SchemaTable[]): SchemaTable[] {
  return [...tables].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The database page's order: the tables somebody named, then the rest that hold rows or cannot say, then the empty
 * ones, which are mostly a system's logs. Each part is by name.
 */
export function usefulFirst(tables: readonly SchemaTable[], isNamed: (table: string) => boolean): SchemaTable[] {
  const part = (table: SchemaTable) => (isNamed(table.name) ? 0 : table.approx_rows === 0 ? 2 : 1);
  return byName(tables).sort((a, b) => part(a) - part(b));
}
