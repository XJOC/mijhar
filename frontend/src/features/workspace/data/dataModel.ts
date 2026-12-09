import type { RecentView } from '../../../api/navigation';
import type { SchemaTable, SourceKind, WorkspaceDatabase } from '../../../api/types';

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

/**
 * The database `/data` opens: the only one, else the last one a table was
 * opened from (the recent list is newest first), else the first by name.
 */
export function entryDatabase(databases: readonly WorkspaceDatabase[], recent: readonly RecentView[] | undefined): number | null {
  const lastTable = recent?.find((view) => view.kind === 'table' && databases.some((database) => database.id === view.project_id));
  if (databases.length === 1 || lastTable === undefined) {
    return [...databases].sort((a, b) => a.name.localeCompare(b.name))[0]?.id ?? null;
  }
  return lastTable.kind === 'table' ? lastTable.project_id : null;
}
