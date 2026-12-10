import { useEffect, useRef } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, FilterValues, PreviewSource } from '../../api/types';
import { PreviewScheduler } from '../builder/previewScheduler';
import { toPreviewBody } from './previewInput';
import type { Preview } from './usePreview';

interface PreviewRequest {
  projectId: number;
  sql: string;
  /** What goes to the server: the SQL, or the question it writes the same SQL of. */
  source: PreviewSource;
  filters: readonly DashboardFilter[];
  values: FilterValues;
}

interface BuilderPreviewInput {
  /** The text the preview runs, with the row cap when the question has no summary; null when there is none to run. */
  sql: string | null;
  /** The question behind the text, with the same cap, for whoever sends no SQL; null for an admin. */
  question: { builder: BuilderDef; widget_id?: number } | null;
  projectId: number;
  filters: readonly DashboardFilter[];
  values: FilterValues;
  preview: Preview;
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
export function useBuilderPreview({ sql, question, projectId, filters, values, preview, runnable, auto }: BuilderPreviewInput) {
  // What the scheduler reads when it sends: the newest request and the preview's newest function.
  const newest = useRef<PreviewRequest | null>(null);
  const runPreview = useRef(preview.runAsync);
  const scheduler = useRef<PreviewScheduler<PreviewRequest> | null>(null);
  const key = sql === null ? null : `${String(projectId)}|${sql}`;

  useEffect(() => {
    runPreview.current = preview.runAsync;
    newest.current = sql === null ? null : { projectId, sql, source: question ?? { sql }, filters, values };
  });

  // Declared before the effect that schedules, so the scheduler exists when a change reaches it.
  useEffect(() => {
    const made = new PreviewScheduler<PreviewRequest>((request) =>
      runPreview.current(request.projectId, toPreviewBody(request.source, request.filters, request.values), request.sql),
    );
    scheduler.current = made;
    return () => {
      made.stop();
      scheduler.current = null;
    };
  }, []);

  // A new text or project is a change to send; the filters and trial values travel with it but start nothing.
  useEffect(() => {
    if (key === null || newest.current === null || !runnable || !auto) {
      scheduler.current?.cancelWaiting();
      return;
    }
    scheduler.current?.schedule(newest.current, key);
  }, [key, runnable, auto]);

  return {
    /** "تشغيل": sent at once, even when the text matches the last preview. */
    runNow: () => {
      if (key !== null && newest.current !== null && runnable) {
        scheduler.current?.runNow(newest.current, key);
      }
    },
  };
}
