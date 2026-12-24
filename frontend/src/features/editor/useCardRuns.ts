import { useEffect, useRef, useState } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { periodRunState, previewMatches, savedPeriodKey, toPreviewBody, trialValues, usesBuilderSummary, type AnalysisPreview } from './previewInput';
import type { BuilderCard, CardAccess } from './useBuilderCard';
import type { Preview } from './usePreview';
import type { WidgetForm } from './widgetInput';

interface CardRunsInput {
  runPath: string | null;
  saved: WidgetForm;
  form: WidgetForm;
  access: CardAccess;
  builder: BuilderCard;
  preview: Preview & { analysis: AnalysisPreview };
  filters: readonly DashboardFilter[];
  values: FilterValues;
  blocked: boolean;
}

/** A late successful mutation can still update lastGood. Never use it as evidence for a different request. */
function currentPreview(input: CardRunsInput, currentSavedRun: boolean): Preview {
  const { form, access, preview, blocked } = input;
  const visual = form.visual_config;
  const { result, lastGood, ranSql } = preview;
  const hidden = { ...preview, result: null, files: null, lastGood: null, pending: false, error: null, ranSql: null };
  if (blocked) return hidden;
  if (visual.period || (visual.pivot_levels && access === 'looks')) {
    if (!currentSavedRun || ranSql !== '') return hidden;
  } else if (ranSql === '' && access !== 'looks') {
    return hidden;
  } else if (!previewMatches(preview.analysis, ranSql) || result?.period) {
    return hidden;
  }
  if (usesBuilderSummary(visual)) {
    return { ...preview, lastGood: lastGood?.result === result ? lastGood : null };
  }
  const previous = lastGood?.result;
  if (previous && previous !== result && (previous.period || (previous.columns[0] === '__level' && previous.columns[1] === '__all'))) {
    return { ...preview, lastGood: null };
  }
  return preview;
}

/** A saved period has its own endpoint. A draft cannot be tested by running the daily query alone. */
export function useCardRuns(input: CardRunsInput) {
  const { runPath, saved, form, access, builder, preview, filters, values, blocked } = input;
  const trial = trialValues(filters, values);
  const period = !!form.visual_config.period;
  const savedKey = access === 'looks' && form.visual_config.pivot_levels
    ? JSON.stringify([runPath, trial])
    : savedPeriodKey(runPath, saved, form, trial);
  const [requested, setRequested] = useState(savedKey);
  if (requested !== null && requested !== savedKey) setRequested(null);
  const runOn = (database: number) => {
    if (!usesBuilderSummary(form.visual_config)) preview.run(database, toPreviewBody(form.sql_query, filters, values));
  };
  const run = () => {
    if (blocked) return;
    if (period || access === 'looks') {
      if (runPath === null || (period && !savedKey)) return;
      setRequested(savedKey);
      preview.runSaved(runPath, trial);
    } else if (builder.active) {
      builder.runNow();
    } else {
      runOn(form.project_id);
    }
  };

  // The builder schedules its own preview except for periods, which only run against a saved placement.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || runPath === null || blocked) return;
    opened.current = true;
    if (period) {
      if (savedKey && requested === savedKey && (access === 'looks' || builder.verdict?.auto)) preview.runSaved(runPath, trial);
    } else if (access === 'looks') {
      preview.runSaved(runPath, {});
    } else if (!usesBuilderSummary(saved.visual_config) && saved.builder === null && saved.sql_query.trim() !== '') {
      preview.run(saved.project_id, toPreviewBody(saved.sql_query, filters, {}));
    }
  }, [runPath, blocked, period, savedKey, requested, builder.verdict?.auto, trial, access, saved, filters, preview]);

  const current = savedKey !== null && requested === savedKey;
  const checked = period && current && !blocked && preview.ranSql === '' && preview.result
    ? periodRunState(form.visual_config, values, preview.result)
    : null;
  return {
    run,
    runOn,
    runnable: !blocked && (!period || savedKey !== null),
    preview: currentPreview(input, current && checked?.show !== false),
    periodProblem: checked?.issue ?? null,
  };
}
