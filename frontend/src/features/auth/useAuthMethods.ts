import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { AuthMethods } from '../../api/types';

/** One request per visit: both pages share this answer, and a retry button refetches it. */
export function useAuthMethods() {
  return useQuery({
    queryKey: ['auth', 'methods'],
    queryFn: ({ signal }) => apiGet<AuthMethods>('/auth/methods', signal),
  });
}
