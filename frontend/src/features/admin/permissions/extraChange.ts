import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { apiSend } from '../../../api/client';
import type { DatabaseGrant, FolderGrant } from '../../../api/types';
import { adminKeys } from '../adminQueries';

/** One added grant, given or taken back. */
export interface Change {
  kind: 'folder' | 'database';
  id: number;
  grant: boolean;
}

function send(userId: number, { kind, id, grant }: Change): Promise<unknown> {
  const path = `/admin/permissions/${kind === 'folder' ? 'folders' : 'databases'}`;
  if (!grant) {
    return apiSend<never>('DELETE', `${path}/${String(userId)}/${String(id)}`);
  }
  const body = kind === 'folder' ? ({ user_id: userId, folder_id: id } satisfies FolderGrant) : ({ user_id: userId, project_id: id } satisfies DatabaseGrant);
  return apiSend('POST', path, body);
}

/** What the last change said, and how to take it back. */
interface Done {
  text: string;
  undo: Change[];
}

/** Additions save at once; the line under the sentence says what happened and offers the way back. */
export function useExtraChange(userId: number) {
  const client = useQueryClient();
  const [done, setDone] = useState<Done | null>(null);
  const change = useMutation({
    mutationFn: async (changes: readonly Change[]) => {
      for (const item of changes) {
        await send(userId, item);
      }
    },
    // Settled, not only succeeded: a run that stopped half way changed something too.
    onSettled: () =>
      Promise.all([client.invalidateQueries({ queryKey: adminKeys.permissions(userId) }), client.invalidateQueries({ queryKey: adminKeys.allViewers })]),
  });
  return {
    pending: change.isPending,
    error: change.error,
    done,
    save: (changes: readonly Change[], text: string) =>
      change.mutate(changes, { onSuccess: () => setDone({ text, undo: changes.map((item) => ({ ...item, grant: !item.grant })) }) }),
    undo: () => done !== null && change.mutate(done.undo, { onSuccess: () => setDone(null) }),
  };
}

export type ExtraChange = ReturnType<typeof useExtraChange>;
