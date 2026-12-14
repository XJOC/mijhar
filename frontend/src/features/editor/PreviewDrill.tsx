import { useState, type ReactNode } from 'react';

import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { DataTable } from '../../components/DataTable';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { CardContext, DrillContext, type PickRequest } from '../dashboards/drillContext';
import { drillQuestion } from './drillQuestion';
import { toPreviewBody } from './previewInput';
import { questionToPreview } from './useBuilderCard';
import type { CardDraft } from './useCardDraft';
import { usePreview } from './usePreview';

export function PreviewDrill({ draft, children }: { draft: CardDraft; children: ReactNode }) {
  const { form, builder, filters, values } = draft;
  const { def, schema } = builder;
  const preview = usePreview();
  const [choice, setChoice] = useState<PickRequest | null>(null);
  if (!def || !schema.data || draft.sqlNewerThanRun || !draft.preview.result || def.breakdowns.length !== 1
    || !['line', 'bar', 'area', 'pie', 'hbar'].includes(form.chart_type)) return children;
  const inspect = (request: PickRequest) => {
    const { column, value } = request.target;
    const detail = schema.data && drillQuestion(def, schema.data, column, value);
    setChoice(request);
    if (detail) preview.run(form.project_id, toPreviewBody(questionToPreview(detail), filters, values));
  };
  if (choice) {
    const back = () => { setChoice(null); preview.reset(); };
    return <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>{t('builder.drill_rows')} · <bdi>{choice.target.value}</bdi></h3>
        <Button onClick={back}>{t('builder.drill_back')}</Button>
      </div>
      {preview.pending ? <Skeleton lines={5} /> : preview.error ? (
        <p role="alert">{errorMessage(preview.error)} <Button onClick={() => inspect(choice)}>{t('action.retry')}</Button></p>
      ) : preview.result ? <>
        <p className="text-label text-muted">{t('builder.first_rows')}</p>
        <DataTable result={preview.result} money={form.visual_config.money} />
      </> : <p role="alert">{t('builder.error_next')}</p>}
    </section>;
  }
  return <DrillContext.Provider value={{ filters: [], applied: {}, pick: inspect }}>
    <CardContext.Provider value={{ id: 0, title: form.title, rows: true, off: false }}>{children}</CardContext.Provider>
  </DrillContext.Provider>;
}
