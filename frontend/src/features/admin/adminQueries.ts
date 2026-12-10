import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import { markSearchStale } from '../../api/search';
import type { Project, User, UserPermissions, WrittenRole } from '../../api/types';

/** Every admin query key starts with "admin", so a prefix reaches all lists of one kind. */
export const adminKeys = {
  users: ['admin', 'users'] as const,
  projects: ['admin', 'projects'] as const,
  allPermissions: ['admin', 'permissions'] as const,
  permissions: (userId: number) => ['admin', 'permissions', userId] as const,
  roles: ['admin', 'roles'] as const,
  /** Who sees each folder: stale after any change to a user, a grant or a role. */
  allViewers: ['admin', 'viewers'] as const,
  viewers: (folderId: number) => ['admin', 'viewers', folderId] as const,
};

export function useUsers(enabled = true) {
  return useQuery({
    queryKey: adminKeys.users,
    queryFn: ({ signal }) => apiGet<User[]>('/admin/users', signal),
    enabled,
  });
}

/** Admin only; `enabled` is false for a viewer, whose request the server would refuse. */
export function useProjects(enabled = true) {
  return useQuery({
    queryKey: adminKeys.projects,
    queryFn: ({ signal }) => apiGet<Project[]>('/admin/projects', signal),
    enabled,
  });
}

/** The written roles, ordered by name; the two built-in ones are not among them. */
export function useRoles() {
  return useQuery({
    queryKey: adminKeys.roles,
    queryFn: ({ signal }) => apiGet<WrittenRole[]>('/admin/roles', signal),
  });
}

export function usePermissions(userId: number) {
  return useQuery({
    queryKey: adminKeys.permissions(userId),
    queryFn: ({ signal }) => apiGet<UserPermissions>(`/admin/permissions?user_id=${String(userId)}`, signal),
  });
}

/**
 * A change that succeeds refetches the lists it touched instead of reloading
 * the page. onSuccess waits for the refetch, so the form stays pending until
 * the new data is on screen and nothing flashes the old value.
 *
 * `before` runs ahead of the refetch. A delete uses it to leave the page of
 * the deleted item: the refetch unmounts that page, and React Query drops
 * callbacks passed to mutate() once their component is gone.
 */
export function useAdminMutation<TVariables, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
  invalidate: readonly QueryKey[],
  before?: () => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      before?.();
      // Not waited for: the index answers as slowly as the slowest database.
      void markSearchStale(queryClient);
      return Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}
