import { useQuery, type QueryState, type UseQueryResult } from '@tanstack/react-query';

import { apiGet, apiGetWithHeaders } from '../../api/client';
import type { QueryResult } from '../../api/types';
import { checkLinkedList, readValueList } from './valueList';

export { LinkedListTruncatedError } from './valueList';

/** Whose filters these are: a dashboard's or a saved question's, which serve their lists at paths of one shape. */
export interface FilterOwner {
  kind: 'dashboards' | 'questions';
  id: number;
}

/** Scope identifies the viewer, access revision and source. A null parent means the child must wait. */
export type LinkedValues =
  | { scope: string; parent?: never }
  | { scope: string; parent: string | null; parentUpdatedAt: number };

const LINKED_FRESH_MS = 55_000;
type ValuesReply = QueryResult & { freshUntil?: number };
type ValuesState = { state: QueryState<ValuesReply> };

function canFetchLinked(owner: FilterOwner, linked: LinkedValues): boolean {
  if (owner.kind !== 'dashboards' || !linked.scope.trim()) return false;
  if (!('parent' in linked)) return true;
  if (!linked.parent?.trim()) return false;
  const age = Date.now() - linked.parentUpdatedAt;
  return age >= 0 && age < LINKED_FRESH_MS;
}

/**
 * Under the owner's own key, so saving it in the editor (which invalidates
 * `['dashboards', id]` or `['questions']`) drops its lists too.
 */
export function filterValuesKey(owner: FilterOwner, name: string, linked?: LinkedValues) {
  const key = [owner.kind, owner.id, 'filters', name, 'values'] as const;
  return linked ? [...key, linked] as const : key;
}

async function linkedReply(owner: FilterOwner, path: string, linked: LinkedValues, signal: AbortSignal): Promise<ValuesReply> {
  // Manual refetch and fetchQuery bypass the observer's enabled flag.
  if (!canFetchLinked(owner, linked)) throw new Error('Missing linked filter context');
  const search = linked.parent ? `?${new URLSearchParams({ parent: linked.parent }).toString()}` : '';
  const startedAt = Date.now();
  const { body, headers } = await apiGetWithHeaders<QueryResult>(path + search, signal);
  checkLinkedList(body);
  const ttl = headers.get('x-mijhar-ttl-ms');
  if (ttl === null || !/^\d+$/.test(ttl)) throw new Error('Missing linked filter lifetime');
  const baseline = linked.parent ? linked.parentUpdatedAt : startedAt;
  const freshUntil = Math.min(startedAt + Number(ttl), baseline + LINKED_FRESH_MS);
  if (freshUntil <= Date.now()) throw new Error('Expired linked filter list');
  return { ...body, freshUntil };
}

function linkedOptions(linked: LinkedValues) {
  return {
    gcTime: 0,
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: ({ state }: ValuesState) => Math.max(0, (state.data?.freshUntil ?? 0) - state.dataUpdatedAt),
    // Only the parent renews. Its new timestamp changes the child's key after verification.
    refetchInterval: ({ state }: ValuesState) => {
      if ('parent' in linked || state.status !== 'success' || state.fetchStatus !== 'idle' || !state.data?.freshUntil) return false;
      return Math.max(1, state.data.freshUntil - Date.now());
    },
  };
}

/** The query's options, apart from the hook so a test can drive an observer with them. */
export function filterValuesOptions(owner: FilterOwner, name: string, enabled: boolean, linked?: LinkedValues) {
  const path = `/${owner.kind}/${String(owner.id)}/filters/${encodeURIComponent(name)}/values`;
  return {
    queryKey: filterValuesKey(owner, name, linked),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      linked ? linkedReply(owner, path, linked, signal) : apiGet<QueryResult>(path, signal),
    enabled: enabled && (!linked || canFetchLinked(owner, linked)),
    ...(linked && linkedOptions(linked)),
    select: readValueList,
    // The panel is loaded on first open and reads these after the reply may
    // have landed. React Query tells a reader only about properties it has
    // read, and the chip reads just `data`, so a failure would never reach the
    // panel (it would show its skeleton for good) unless asked for here.
    notifyOnChangeProps: [
      'status', 'error', 'data', 'dataUpdatedAt', ...(linked ? ['fetchStatus', 'isStale'] as const : []),
    ] satisfies (keyof UseQueryResult)[],
  };
}

/**
 * Whether the list is asked for: while the viewer has the filter open, or
 * when the link already holds a value, which the chip names by its label. A
 * filter with neither asks for nothing. Both use one query key, so opening a
 * filter whose list is already loading or loaded sends no second request.
 */
export function wantsValues(open: boolean, applied: readonly string[]): boolean {
  return open || applied.length > 0;
}

/**
 * Independent lists follow the project's staleTime. Linked lists last only
 * while observed and never beyond the server's remaining lifetime.
 */
export function useFilterValues(owner: FilterOwner, name: string, enabled: boolean, linked?: LinkedValues) {
  return useQuery(filterValuesOptions(owner, name, enabled, linked));
}

export type FilterValuesQuery = ReturnType<typeof useFilterValues>;
