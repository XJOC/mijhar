import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { WorkspaceTree } from '../../api/types';

/** Admin changes to projects, folders and dashboards invalidate this key. */
export const WORKSPACE_TREE_KEY = ['workspace', 'tree'] as const;

export function useWorkspaceTree() {
  return useQuery({
    queryKey: WORKSPACE_TREE_KEY,
    queryFn: ({ signal }) => apiGet<WorkspaceTree>('/workspace/tree', signal),
  });
}
