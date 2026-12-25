import { useEffect, useRef } from 'react';

import type { DashboardFilter, FilterValues, PreviewSource } from '../../api/types';
import { PreviewScheduler } from '../builder/previewScheduler';
import { toPreviewBody, type AnalysisPreview } from './previewInput';
import type { Preview } from './usePreview';

interface PreviewRequest {
  projectId: number;
  sql: string;
  /** What goes to the server: the SQL, or the question it writes the same SQL of. */
  source: PreviewSource;
  whole: PreviewSource | null;
  filters: readonly DashboardFilter[];
  values: FilterValues;
}

interface BuilderPreviewInput {
  /** The text the preview runs, with the row cap when the question has no summary; null when there is none to run. */
  sql: string | null;
  /** The question behind the text, with the same cap, for whoever sends no SQL; null for an admin. */
  question: PreviewSource | null;
  /** The same without the cap, for the files of the result; null when nothing is capped. */
  whole: PreviewSource | null;
  projectId: number;
  filters: readonly DashboardFilter[];
  values: FilterValues;
  /** The draft carries the request override through the builder for both admin and author previews. */
  preview: Preview & { analysis?: AnalysisPreview };
  /** The question can run: it has a table and nothing in it is gone. */
  runnable: boolean;
  /** The tables are small enough for the preview to run by itself. */
  auto: boolean;
}

/**
 * Runs the builder's preview by the rules of PROJECT_PLAN section 8: a confirmed change runs after 400 ms, one
 * request at a time, never the same text twice in a row. The scheduler holds those rules; this feeds it the
 * newest request and sends it through the editor's preview.
 */
export function useBuilderPreview({ sql, question, whole, projectId, filters, values, preview, runnable, auto }: BuilderPreviewInput) {
  // What the scheduler reads when it sends: the newest request and the preview's newest function.
  const newest = useRef<PreviewRequest | null>(null);
  const runPreview = useRef(preview.runAsync);
  const scheduler = useRef<PreviewScheduler<PreviewRequest> | null>(null);
  const { analysis } = preview;
  const key = sql === null || analysis === null ? null : analysis?.scheduleKey ?? `${String(projectId)}|${sql}`;

  useEffect(() => {
    runPreview.current = preview.runAsync;
    newest.current = sql === null || analysis === null
      ? null
      : {
          projectId, sql: analysis?.key ?? sql, source: analysis?.source ?? question ?? { sql },
          // A pivot is never capped, so its files are asked for with the definition that ran.
          whole: analysis ? null : whole, filters, values,
        };
  });

  // Declared before the effect that schedules, so the scheduler exists when a change reaches it.
  useEffect(() => {
    const made = new PreviewScheduler<PreviewRequest>((request) => {
      // Trial input can invalidate a queued pivot without scheduling a run for each keystroke.
      if (request.source.pivot_visual && request.sql !== newest.current?.sql) return Promise.resolve(false);
      const body = (source: PreviewSource) => toPreviewBody(source, request.filters, request.values);
      return runPreview.current(request.projectId, body(request.source), request.sql, request.whole === null ? undefined : body(request.whole));
    });
    scheduler.current = made;
    return () => {
      made.stop();
      scheduler.current = null;
    };
  }, []);

  // A pivot binds the full definition and its scope, even when the flat SQL has not changed.
  useEffect(() => {
    if (sql === null) {
      scheduler.current?.forget();
      return;
    }
    if (key === null || newest.current === null || !runnable || !auto) {
      scheduler.current?.cancelWaiting();
      return;
    }
    scheduler.current?.schedule(newest.current, key);
  }, [sql, key, runnable, auto]);

  return {
    /** "تشغيل": sent at once, even when the text matches the last preview. */
    runNow: () => {
      if (key !== null && newest.current !== null && runnable) {
        scheduler.current?.runNow(newest.current, key);
      }
    },
  };
}
