import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { apiSend } from '../../api/client';
import type { FilterValues, PreviewSqlBody, QueryResult, RunRequest } from '../../api/types';

/** A successful preview and when it arrived, for the "preview 09:14" stamp. */
export interface PreviewResultAt {
  result: QueryResult;
  at: number;
}

/** One preview request: where it goes, what it sends, and the SQL its result is of. */
interface PreviewRequest {
  path: string;
  body: PreviewSqlBody | RunRequest;
  /** Compared with the editor's SQL to tell a stale result; blank for a saved card's own run. */
  text: string;
}

/** The card's project travels with the SQL or the question, since it can be changed. */
function unsaved(projectId: number, body: PreviewSqlBody, text: string | undefined): PreviewRequest {
  return { path: `/projects/${String(projectId)}/preview-sql`, body, text: text ?? ('sql' in body ? body.sql : '') };
}

/**
 * Runs what is not saved yet on a project, or a saved card for someone who may not see its SQL. A mutation, not a
 * query: it runs only when asked, and nothing should cache or refetch it.
 */
export function usePreview() {
  // Kept apart from the mutation's own data so a failed run does not take
  // away the columns the axes are picked from.
  const [lastGood, setLastGood] = useState<PreviewResultAt | null>(null);
  const preview = useMutation({
    mutationFn: async ({ path, body }: PreviewRequest) => {
      const result = await apiSend<QueryResult>('POST', path, body);
      if (result === null) {
        throw new Error('preview reply had no body');
      }
      return result;
    },
    onSuccess: (result) => setLastGood({ result, at: Date.now() }),
  });
  return {
    /** `text` names the SQL of a question sent as a definition, which the body does not hold. */
    run: (projectId: number, body: PreviewSqlBody, text?: string) => preview.mutate(unsaved(projectId, body, text)),
    /** Resolves true when the preview succeeded and false when it failed, so a scheduler can wait for it. */
    runAsync: (projectId: number, body: PreviewSqlBody, text?: string) =>
      preview.mutateAsync(unsaved(projectId, body, text)).then(
        () => true,
        () => false,
      ),
    /** The saved card as the board runs it, with the editor's trial filter values. */
    runCard: (widgetId: number, filters: FilterValues) => preview.mutate({ path: `/widgets/${String(widgetId)}/run`, body: { filters }, text: '' }),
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
    /** The SQL the latest run was of, so the editor knows when the text moved on; null before any run. */
    ranSql: preview.variables?.text ?? null,
  };
}

export type Preview = ReturnType<typeof usePreview>;
