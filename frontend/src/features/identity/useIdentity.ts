import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Identity } from '../../api/identity';
import { IDENTITY_KEY } from './brand';

/**
 * GET /identity, once per page load and without a session: the login page and a
 * public link show it too. A save puts the server's answer in its place.
 */
export function useIdentity() {
  return useQuery({
    queryKey: IDENTITY_KEY,
    queryFn: ({ signal }) => apiGet<Identity>('/identity', signal),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}
