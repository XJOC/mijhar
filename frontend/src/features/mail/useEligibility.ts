import { useQueries } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { User, UserPermissions } from '../../api/types';
import { adminKeys } from '../admin/adminQueries';
import { eligibility, type Eligibility, type Reach } from './recipients';

/**
 * Whether each active person may open the card, fetching a viewer's permissions only once `enabled`
 * (the picker was opened). An admin needs no request. The permissions screen shares the cache.
 */
export function useEligibility(users: readonly User[], reach: Reach | null, enabled: boolean): (user: User) => Eligibility {
  const viewers = users.filter((user) => user.role === 'viewer' && user.is_active);
  const results = useQueries({
    queries: viewers.map((user) => ({
      queryKey: adminKeys.permissions(user.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => apiGet<UserPermissions>(`/admin/permissions?user_id=${String(user.id)}`, signal),
      enabled: enabled && reach !== null,
    })),
  });
  return (user) => {
    if (reach === null) {
      return { ok: false, reason: 'checking' };
    }
    const index = viewers.findIndex((viewer) => viewer.id === user.id);
    return eligibility(user, index < 0 ? undefined : results[index]?.data, reach);
  };
}
