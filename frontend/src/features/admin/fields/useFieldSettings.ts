import { useQuery, type QueryClient } from '@tanstack/react-query';

import { accessDenied, currentAccessKey } from '../../../api/session';
import { ME_QUERY_KEY } from '../../auth/useMe';
import { readSettings } from './api';

export function fieldKey(projectId: number, identity: string) {
  return ['admin', 'fields', projectId, identity] as const;
}

export function useFieldSettings(projectId: number, identity: string) {
  return useQuery({
    queryKey: fieldKey(projectId, identity),
    queryFn: ({ signal }) => readSettings(projectId, undefined, signal),
    gcTime: 0,
    retry: false,
    retryOnMount: false,
  });
}

export async function refreshAccess(client: QueryClient, identity: string) {
  const current = () => !accessDenied() && currentAccessKey(client) === identity;
  if (!current()) return;
  const content = { predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[0] !== 'auth' };
  client.removeQueries({ ...content, type: 'inactive' });
  client.getMutationCache().clear();
  void client.cancelQueries(content);
  // AuthGuard covers the page during this check. A new identity already purges all content.
  await client.refetchQueries({ queryKey: ME_QUERY_KEY, exact: true });
  if (!current()) return;
  if (client.getQueryState(ME_QUERY_KEY)?.status === 'success') {
    await client.resetQueries(content);
  } else {
    client.removeQueries(content);
  }
}
