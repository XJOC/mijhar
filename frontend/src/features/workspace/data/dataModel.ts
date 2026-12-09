import type { Project, SchemaTable, SourceKind } from '../../../api/types';

/** What the data map shows of one database, read from its schema. */
export interface DatabaseSummary {
  tableCount: number;
  /** The three tables with the most rows, the largest first. */
  largest: string[];
}

const LARGEST_SHOWN = 3;

/** Tables by approximate rows, most first; views (no estimate) last, ties by name. */
export function largestTables(tables: readonly SchemaTable[]): SchemaTable[] {
  return [...tables].sort((a, b) => (b.approx_rows ?? -1) - (a.approx_rows ?? -1) || a.name.localeCompare(b.name));
}

export function summarize(tables: readonly SchemaTable[]): DatabaseSummary {
  return {
    tableCount: tables.length,
    largest: largestTables(tables)
      .slice(0, LARGEST_SHOWN)
      .map((table) => table.name),
  };
}

const ENGINES: Record<SourceKind, string> = { mysql: 'MySQL', postgres: 'PostgreSQL', sqlite: 'SQLite' };

/** The engine's name from a project's `kind`; the server does not say the version. */
export function engineLabel(kind: SourceKind): string {
  return ENGINES[kind];
}

/** The engine of one project, from the admin list; null when the list is not there (a viewer has none). */
export function engineOf(projects: readonly Project[] | undefined, id: number): string | null {
  const kind = projects?.find((project) => project.id === id)?.kind;
  return kind === undefined ? null : engineLabel(kind);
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
