import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Folder, Project, User, UserPermissions } from '../../api/types';

/** Every admin query key starts with "admin", so a prefix reaches all lists of one kind. */
export const adminKeys = {
  users: ['admin', 'users'] as const,
  projects: ['admin', 'projects'] as const,
  allFolders: ['admin', 'folders'] as const,
  folders: (projectId: number) => ['admin', 'folders', projectId] as const,
  allPermissions: ['admin', 'permissions'] as const,
  permissions: (userId: number) => ['admin', 'permissions', userId] as const,
};

export function useUsers() {
  return useQuery({
    queryKey: adminKeys.users,
    queryFn: ({ signal }) => apiGet<User[]>('/admin/users', signal),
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

export function useFolders(projectId: number) {
  return useQuery({
    queryKey: adminKeys.folders(projectId),
    queryFn: ({ signal }) => apiGet<Folder[]>(`/admin/folders?project_id=${String(projectId)}`, signal),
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
      return Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}
