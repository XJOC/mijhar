// GET /admin/trash and its two actions (PROJECT_PLAN.md section 8, "المهملات"). Change the plan
// first, then this file.

import { apiGet, apiSend } from './client';
import type { DeleteLock } from './types';

export const TRASH_KEY = ['admin', 'trash'] as const;

export type TrashKind = 'dashboard' | 'question';

export interface TrashItem {
  kind: TrashKind;
  id: number;
  folder_id: number;
  title: string;
  /** As `updated_at` in the tree. */
  trashed_at: string;
  /** Keeps a builder from restoring or purging a dashboard; null for a question and for an admin. */
  delete_lock: DeleteLock | null;
}

/** Newest first, 500 at most; `truncated` says there are more. */
export interface TrashList {
  items: TrashItem[];
  truncated: boolean;
}

export function trashQuery() {
  return {
    queryKey: TRASH_KEY,
    queryFn: ({ signal }: { signal: AbortSignal }) => apiGet<TrashList>('/admin/trash', signal),
    // Others move things here too, so every visit asks again.
    staleTime: 0,
  };
}

type Named = Pick<TrashItem, 'kind' | 'id'>;

export function restoreTrashed({ kind, id }: Named) {
  return apiSend<never>('POST', `/admin/trash/${kind}/${String(id)}/restore`);
}

export function purgeTrashed({ kind, id }: Named) {
  return apiSend<never>('DELETE', `/admin/trash/${kind}/${String(id)}`);
}
