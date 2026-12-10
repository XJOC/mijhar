import { useEffect, useRef } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { toPreviewBody, trialValues } from './previewInput';
import type { BuilderCard, CardAccess } from './useBuilderCard';
import type { Preview } from './usePreview';
import type { WidgetForm } from './widgetInput';

interface CardRunsInput {
  /** Where the saved content runs as it is; null for a new one. */
  runPath: string | null;
  /** The card as it was opened. */
  saved: WidgetForm;
  form: WidgetForm;
  access: CardAccess;
  builder: BuilderCard;
  preview: Preview;
  filters: readonly DashboardFilter[];
  values: FilterValues;
}

/** What "تشغيل" runs for what the person may write of the card, and the run a saved card opens with. */
export function useCardRuns({ runPath, saved, form, access, builder, preview, filters, values }: CardRunsInput) {
  const runOn = (database: number) => preview.run(database, toPreviewBody(form.sql_query, filters, values));
  // With looks alone, "run" is the saved card as its board runs it, or the saved question as its page does.
  const runSaved = () => runPath !== null && preview.runSaved(runPath, trialValues(filters, values));
  const runText = () => runOn(form.project_id);
  const run = () => (access === 'looks' ? runSaved() : builder.active ? builder.runNow() : runText());

  // A saved card opens showing itself in its row, as the board would run it with no filter values. Once: the ref
  // keeps a second mount in development from running it again. A builder card is run by the builder.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || runPath === null) {
      return;
    }
    if (access === 'looks') {
      opened.current = true;
      preview.runSaved(runPath, {});
    } else if (saved.builder === null && saved.sql_query.trim() !== '') {
      opened.current = true;
      preview.run(saved.project_id, toPreviewBody(saved.sql_query, filters, {}));
    }
  }, [runPath, access, saved, filters, preview]);

  return { run, runOn };
}
