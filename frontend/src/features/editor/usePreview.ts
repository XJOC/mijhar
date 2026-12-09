import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { apiSend } from '../../api/client';
import type { PreviewSqlBody, QueryResult } from '../../api/types';

/** A successful preview and when it arrived, for the "preview 09:14" stamp. */
export interface PreviewResultAt {
  result: QueryResult;
  at: number;
}

/** One preview request: the card's project travels with the SQL, since the admin can change it. */
interface PreviewRequest {
  projectId: number;
  body: PreviewSqlBody;
}

/**
 * Runs unsaved SQL on a project. A mutation, not a query: it runs only when
 * the admin asks, and nothing should cache or refetch it.
 */
export function usePreview() {
  // Kept apart from the mutation's own data so a failed run does not take
  // away the columns the axes are picked from.
  const [lastGood, setLastGood] = useState<PreviewResultAt | null>(null);
  const preview = useMutation({
    mutationFn: async ({ projectId, body }: PreviewRequest) => {
      const result = await apiSend<QueryResult>('POST', `/projects/${String(projectId)}/preview-sql`, body);
      if (result === null) {
        throw new Error('preview reply had no body');
      }
      return result;
    },
    onSuccess: (result) => setLastGood({ result, at: Date.now() }),
  });
  return {
    run: (projectId: number, body: PreviewSqlBody) => preview.mutate({ projectId, body }),
    /** Resolves true when the preview succeeded and false when it failed, so a scheduler can wait for it. */
    runAsync: (projectId: number, body: PreviewSqlBody) =>
      preview.mutateAsync({ projectId, body }).then(
        () => true,
        () => false,
      ),
    /** Forgets the last run, so a preview of one project or filter never shows beside another's. */
    reset: () => {
      preview.reset();
      setLastGood(null);
    },
    pending: preview.isPending,
    error: preview.error,
    /** The result of the latest run, or null when it failed or none ran yet. */
    result: preview.isSuccess ? preview.data : null,
    lastGood,
    /** The SQL the latest run sent, so the editor knows when the text moved on; null before any run. */
    ranSql: preview.variables?.body.sql ?? null,
  };
}

export type Preview = ReturnType<typeof usePreview>;
