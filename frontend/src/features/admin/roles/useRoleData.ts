import { useMemo } from 'react';

import type { User, WorkspaceDatabase, WrittenRole } from '../../../api/types';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { useProjects, useRoles, useUsers } from '../adminQueries';
import { indexFolders, type FolderIndex } from './folderIndex';

export type RoleDatabaseView = WorkspaceDatabase & { field_suspended?: boolean };
export type RoleIndex = FolderIndex & { editableDatabases?: ReadonlySet<number> };

export interface RoleData {
  roles: readonly WrittenRole[];
  index: RoleIndex;
  databases: readonly RoleDatabaseView[];
  users: readonly User[];
}

type Loaded = { status: 'loading' } | { status: 'error'; error: unknown; retry: () => void } | { status: 'ready'; data: RoleData };

// The admin list supplies labels only. Absence from discovery means unavailable,
// even when the connection itself is active.
export function roleDatabases(
  tree: readonly WorkspaceDatabase[],
  projects: readonly WorkspaceDatabase[],
  roles: readonly WrittenRole[],
) {
  const byId = new Map<number, RoleDatabaseView>();
  const editableDatabases = new Set<number>();
  for (const { id, name, kind, is_active } of projects) {
    byId.set(id, { id, name, kind, is_active, field_suspended: true });
  }
  for (const db of tree) {
    const project = byId.get(db.id);
    if (!project || project.kind !== db.kind || project.is_active !== db.is_active) {
      if (!project) byId.set(db.id, { ...db, field_suspended: true });
      continue;
    }
    byId.set(db.id, db);
    if (!db.field_scope) editableDatabases.add(db.id);
  }
  for (const role of roles) {
    for (const { project_id: id, field_scope } of role.databases) {
      if (!field_scope) continue;
      editableDatabases.delete(id);
      const db = byId.get(id);
      if (!db) {
        // Only MySQL supports field protection. Both lists can lag a saved grant.
        byId.set(id, { id, name: String(id), kind: 'mysql', is_active: false, field_suspended: true });
      } else if (!db.field_scope && !db.field_suspended) {
        byId.set(id, { ...db, field_suspended: true });
      }
    }
  }
  return { databases: [...byId.values()], editableDatabases };
}

export function useRoleData(): Loaded {
  const roles = useRoles();
  const tree = useWorkspaceTree();
  const users = useUsers();
  const projects = useProjects();
  const data = useMemo(() => {
    if (!tree.data || !projects.data || !roles.data) return undefined;
    const { databases, editableDatabases } = roleDatabases(tree.data.databases, projects.data, roles.data);
    return { index: { ...indexFolders(tree.data.projects), editableDatabases }, databases, roles: roles.data };
  }, [tree.data, projects.data, roles.data]);

  if (data && users.data) return { status: 'ready', data: { ...data, users: users.data } };
  const failed = [roles, tree, users, projects].filter((query) => query.isError);
  if (failed.length > 0) {
    return { status: 'error', error: failed[0]?.error, retry: () => failed.forEach((query) => void query.refetch()) };
  }
  return { status: 'loading' };
}
