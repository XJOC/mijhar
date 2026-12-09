import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Schema, SchemaTable } from '../../api/types';

// The data map, the data column and the table pages all read this entry, so
// it is read once per five minutes instead of once per screen.
const SCHEMA_STALE_MS = 5 * 60 * 1000;

/** One cached schema per project; the editor's completion reads the same entry. */
export function schemaQueryKey(projectId: number) {
  return ['projects', projectId, 'schema'] as const;
}

export function useSchema(projectId: number, enabled = true) {
  return useQuery({
    queryKey: schemaQueryKey(projectId),
    queryFn: ({ signal }) => apiGet<Schema>(`/projects/${String(projectId)}/schema`, signal),
    enabled,
    staleTime: SCHEMA_STALE_MS,
  });
}

/**
 * Tables whose name holds the typed text, ignoring case and surrounding spaces.
 * With `labelOf`, the name the admin wrote is searched too.
 */
export function filterTables(
  tables: SchemaTable[],
  text: string,
  labelOf?: (table: string) => string | null,
): SchemaTable[] {
  const needle = text.trim().toLocaleLowerCase();
  if (needle === '') {
    return tables;
  }
  const holds = (value: string | null | undefined) => value?.toLocaleLowerCase().includes(needle) === true;
  return tables.filter((table) => holds(table.name) || holds(labelOf?.(table.name)));
}

/** The table with exactly this name: the server matches names case-sensitively too. */
export function findTable(schema: Schema, name: string): SchemaTable | undefined {
  return schema.tables.find((table) => table.name === name);
}

/** A database's page: its tables. */
export function tablesPath(projectId: number): string {
  return `/data/${String(projectId)}`;
}

/** The project id from the route, or null when it is not a positive whole number. */
export function parseProjectId(raw: string | undefined): number | null {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
