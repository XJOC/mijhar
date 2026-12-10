import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { FolderViewers } from '../../api/types';
import { adminKeys } from '../admin/adminQueries';
import { eligibleAmong } from './recipients';

/** Who may receive from a folder: one request, sent only once `enabled` (the picker was opened). */
export function useViewers(folderId: number | null, enabled: boolean) {
  const viewers = useQuery({
    queryKey: adminKeys.viewers(folderId ?? 0),
    queryFn: ({ signal }) => apiGet<FolderViewers>(`/admin/folders/${String(folderId)}/viewers`, signal),
    enabled: enabled && folderId !== null,
  });
  return {
    eligibility: eligibleAmong(viewers.data?.user_ids, viewers.isError),
    error: viewers.error,
    retry: () => void viewers.refetch(),
  };
}
