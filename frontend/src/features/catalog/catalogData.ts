import { queryOptions, type QueryClient } from '@tanstack/react-query';

import { listModels } from '../../api/catalog';
import type { Model } from '../../api/catalogTypes';
import { apiGet, ApiError } from '../../api/client';
import { questionQuery } from '../../api/questions';
import { accessDenied, accessKey, currentAccessKey } from '../../api/session';
import type { Me } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { isModelSource, type CatalogRoute } from './catalogRoute';

export type CatalogContent =
  | { kind: 'list'; models: Model[] }
  | { kind: 'model'; model: Model }
  | { kind: 'edit'; questionId: number; title: string; model: Model | null };

async function readContent(route: CatalogRoute, admin: boolean, signal: AbortSignal): Promise<CatalogContent | null> {
  const { projectId, folderId, modelId, questionId } = route;
  if (questionId !== undefined && !admin) return null;
  const items = await listModels(projectId, folderId, signal);
  signal.throwIfAborted();
  const models = items.filter((item) =>
    item.project_id === projectId && item.revision > 0 && (item.active === true || admin));

  if (questionId !== undefined) {
    // Never put a saved question's SQL or definition in the catalog cache.
    const source = await questionQuery(questionId).queryFn({ signal });
    if (source.id !== questionId || !isModelSource(source, projectId)) return null;
    const model = models.find((item) => item.question_id === questionId) ?? null;
    return { kind: 'edit', questionId, title: source.title, model };
  }
  if (modelId === undefined) return { kind: 'list', models };
  const model = models.find((item) => item.id === modelId);
  return model ? { kind: 'model', model } : null;
}

export function catalogQuery(route: CatalogRoute, { identity, admin }: { identity: string; admin: boolean }) {
  return queryOptions({
    queryKey: ['catalog', 'home', identity, route] as const,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    queryFn: async ({ client, signal }) => {
      const current = () => !accessDenied() && currentAccessKey(client) === identity;
      if (!current()) return null;
      const content = await readContent(route, admin, signal).catch((error: unknown) => {
        // A failed refetch normally keeps the last successful result in memory.
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      });
      signal.throwIfAborted();
      if (!current()) return null;
      // The list and the question can have been served to different sessions.
      const fresh = await apiGet<Me>('/auth/me', signal);
      signal.throwIfAborted();
      if (!current()) return null;
      if (accessKey(fresh) !== identity) {
        client.setQueryData(ME_QUERY_KEY, fresh);
        return null;
      }
      return content;
    },
  });
}

// A child can discover a withdrawn source after its name has appeared in the page heading.
// A placement's 404 concerns the target board alone.
export function watchSourceLoss(client: QueryClient, close: () => void) {
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'error' || !event.query.isActive()) return;
    const [root, tool] = event.query.queryKey;
    if (root !== 'catalog' || tool === 'home' || tool === 'placement') return;
    const error = event.action.error;
    if (error instanceof ApiError && [401, 403, 404].includes(error.status)) close();
  });
}
