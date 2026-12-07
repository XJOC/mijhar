import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Me } from '../../api/types';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

export function useMe() {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: ({ signal }) => apiGet<Me>('/auth/me', signal),
  });
}
