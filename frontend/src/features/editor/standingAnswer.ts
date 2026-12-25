import { useState } from 'react';

import type { QueryResult } from '../../api/types';
import { usesBuilderSummary } from './previewInput';
import { validAxes } from './rareAxes';
import type { CardDraft } from './useCardDraft';
import type { Preview } from './usePreview';
import type { WidgetForm } from './widgetInput';

type Asked = Pick<CardDraft, 'form' | 'preview' | 'sqlNewerThanRun'>;

/** The last answer that came, with the form it was drawn by. */
export interface InHand {
  form: WidgetForm;
  result: QueryResult;
}

/** What is drawn: an answer, and the form it is drawn by. */
export interface StandingAnswer {
  form: WidgetForm;
  preview: Preview;
  /** The question has moved on, and the next answer is not here yet. */
  old: boolean;
}

/** What is in hand now. A failure drops it, and so does an answer that was cleared. */
export function inHand(last: InHand | null, { form, preview, sqlNewerThanRun }: Asked): InHand | null {
  if (preview.error !== null || (last !== null && last.form.project_id !== form.project_id)) return null;
  return sqlNewerThanRun || preview.pending ? last : preview.result && { form, result: preview.result };
}

/** A drawing changed over the same question goes with the rows in hand, but one that crosses two names finds none there. */
function overOldRows(form: WidgetForm, result: QueryResult): WidgetForm {
  return form.chart_type === 'pivot' && !validAxes('pivot', form.visual_config, result) ? { ...form, chart_type: 'table' } : form;
}

/**
 * The next answer takes a moment to come after a change, and the one in hand cannot be drawn by the new question: its
 * columns are others. So it stands just as it was until the next one is here. A summary that says itself what it
 * lacks is never shown old.
 */
export function standing({ form, preview, sqlNewerThanRun }: Asked, last: InHand | null): StandingAnswer {
  if (last === null || !(sqlNewerThanRun || preview.pending) || usesBuilderSummary(form.visual_config)) return { form, preview, old: false };
  return {
    form: last.form.builder === form.builder ? overOldRows(form, last.result) : last.form,
    preview: { ...preview, pending: false, result: last.result },
    old: true,
  };
}

export function useStandingAnswer(draft: Asked): StandingAnswer {
  const [last, setLast] = useState<InHand | null>(null);
  const now = inHand(last, draft);
  if (now?.form !== last?.form || now?.result !== last?.result) setLast(now);
  return standing(draft, now);
}
