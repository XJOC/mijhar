import { useMemo } from 'react';

import type { User, WorkspaceDatabase, WrittenRole } from '../../../api/types';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { useRoles, useUsers } from '../adminQueries';
import { indexFolders, type FolderIndex } from './folderIndex';

export interface RoleData {
  roles: readonly WrittenRole[];
  index: FolderIndex;
  databases: readonly WorkspaceDatabase[];
  users: readonly User[];
}

type Loaded = { status: 'loading' } | { status: 'error'; error: unknown; retry: () => void } | { status: 'ready'; data: RoleData };

/**
 * What the role screens are drawn from, asked for once and side by side: the
 * roles, the tree with its databases, and the people who hold the roles. A
 * later refetch that fails keeps what is on screen, so it never drops a draft.
 */
export function useRoleData(): Loaded {
  const roles = useRoles();
  const tree = useWorkspaceTree();
  const users = useUsers();
  const index = useMemo(() => (tree.data === undefined ? undefined : indexFolders(tree.data.projects)), [tree.data]);

  if (roles.data !== undefined && tree.data !== undefined && users.data !== undefined && index !== undefined) {
    return { status: 'ready', data: { roles: roles.data, index, databases: tree.data.databases, users: users.data } };
  }
  const failed = [roles, tree, users].filter((query) => query.isError);
  if (failed.length > 0) {
    return { status: 'error', error: failed[0]?.error, retry: () => failed.forEach((query) => void query.refetch()) };
  }
  return { status: 'loading' };
}
