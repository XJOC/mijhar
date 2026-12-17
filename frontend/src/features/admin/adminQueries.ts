import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import { SEARCH_INDEX_KEY } from '../../api/search';
import { accessDenied, currentAccessKey } from '../../api/session';
import type { Project, SignInSettings, User, WrittenRole } from '../../api/types';

/** Every admin query key starts with "admin", so a prefix reaches all lists of one kind. */
export const adminKeys = {
  users: ['admin', 'users'] as const,
  projects: ['admin', 'projects'] as const,
  roles: ['admin', 'roles'] as const,
  signIn: ['admin', 'sign-in'] as const,
  /** Who sees each folder: stale after any change to a user or a role. */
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

/** Who may sign in with the identity provider, and whether a first sign-in makes the account. */
export function useSignIn() {
  return useQuery({
    queryKey: adminKeys.signIn,
    queryFn: ({ signal }) => apiGet<SignInSettings>('/admin/sign-in', signal),
  });
}

/** The roles people hold: the admin role first, then the others by name. */
export function useRoles() {
  return useQuery({
    queryKey: adminKeys.roles,
    queryFn: ({ signal }) => apiGet<WrittenRole[]>('/admin/roles', signal),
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
    onMutate: () => {
      const key = currentAccessKey(queryClient);
      // Clearing the cache leaves pending promises alive, even across a change back to the same key.
      function current(): boolean {
        return key !== undefined && !accessDenied() && currentAccessKey(queryClient) === key
          && queryClient.getMutationCache().find({ predicate: (entry) => entry.state.context === current }) !== undefined;
      }
      return current;
    },
    onSuccess: (_data, _variables, current) => {
      if (!current()) return;
      before?.();
      // Not waited for: the index answers as slowly as the slowest database.
      const search = { queryKey: SEARCH_INDEX_KEY };
      void queryClient.cancelQueries(search).then(() => {
        if (current()) return queryClient.invalidateQueries(search);
      });
      return Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}
