import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { createPublicLink, fetchPublicLinks, PUBLIC_LINKS_KEY, publicLinksKey, revokePublicLink } from '../../api/publicLinks';
import type { FilterValues } from '../../api/types';

/** The links of one dashboard, or every link when `dashboardId` is null (the Admin list). */
export function usePublicLinks(dashboardId: number | null, enabled = true) {
  return useQuery({
    queryKey: publicLinksKey(dashboardId),
    queryFn: ({ signal }) => fetchPublicLinks(dashboardId, signal),
    enabled,
  });
}

/** The created link, with its token, stays in this mutation's data only: nothing caches it. */
export function useCreatePublicLink(dashboardId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (filters: FilterValues) => createPublicLink(dashboardId, filters),
    onSuccess: () => client.invalidateQueries({ queryKey: PUBLIC_LINKS_KEY }),
  });
}

export function useRevokePublicLink() {
  return useMutation({ mutationFn: (id: number) => revokePublicLink(id) });
}

export function useRefreshLinks() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: PUBLIC_LINKS_KEY });
}
