import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { apiSend } from '../../api/client';
import type { PreviewSqlBody, QueryResult } from '../../api/types';

/**
 * Runs unsaved SQL on the project. A mutation, not a query: it runs only when
 * the admin asks, and nothing should cache or refetch it.
 */
export function usePreview(projectId: number) {
  // Kept apart from the mutation's own data so a failed run does not take
  // away the columns the axes are picked from.
  const [lastGood, setLastGood] = useState<QueryResult | null>(null);
  const preview = useMutation({
    mutationFn: async (body: PreviewSqlBody) => {
      const result = await apiSend<QueryResult>('POST', `/projects/${String(projectId)}/preview-sql`, body);
      if (result === null) {
        throw new Error('preview reply had no body');
      }
      return result;
    },
    onSuccess: setLastGood,
  });
  return {
    run: (body: PreviewSqlBody) => preview.mutate(body),
    pending: preview.isPending,
    error: preview.error,
    /** The result of the latest run, or null when it failed or none ran yet. */
    result: preview.isSuccess ? preview.data : null,
    lastGood,
  };
}
