import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Schema, SchemaTable } from '../../api/types';

/** One cached schema per project; the editor's completion reads the same entry. */
export function schemaQueryKey(projectId: number) {
  return ['projects', projectId, 'schema'] as const;
}

export function useSchema(projectId: number, enabled = true) {
  return useQuery({
    queryKey: schemaQueryKey(projectId),
    queryFn: ({ signal }) => apiGet<Schema>(`/projects/${String(projectId)}/schema`, signal),
    enabled,
  });
}

/** Tables whose name holds the typed text, ignoring case and surrounding spaces. */
export function filterTables(tables: SchemaTable[], text: string): SchemaTable[] {
  const needle = text.trim().toLocaleLowerCase();
  if (needle === '') {
    return tables;
  }
  return tables.filter((table) => table.name.toLocaleLowerCase().includes(needle));
}

/** The table with exactly this name: the server matches names case-sensitively too. */
export function findTable(schema: Schema, name: string): SchemaTable | undefined {
  return schema.tables.find((table) => table.name === name);
}

export function tablesPath(projectId: number): string {
  return `/projects/${String(projectId)}/tables`;
}

/** The project id from the route, or null when it is not a positive whole number. */
export function parseProjectId(raw: string | undefined): number | null {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
