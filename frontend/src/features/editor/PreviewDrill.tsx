import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { readErrorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { DataTable } from '../../components/DataTable';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { CardContext, DrillContext, type CardInfo, type DrillApi, type PickRequest } from '../dashboards/drillContext';
import { drillQuestion } from './drillQuestion';
import { toPreviewBody } from './previewInput';
import { questionToPreview } from './useBuilderCard';
import type { CardDraft } from './useCardDraft';
import { usePreview } from './usePreview';

/**
 * What the drawing under a pressed mark is told. It stays the same object from one render to the next: a chart is
 * drawn anew for a new one, and an editor renders at every key.
 */
function useMarkContext(drills: boolean, title: string, inspect: (request: PickRequest) => void) {
  const outerDrill = useContext(DrillContext);
  const outerCard = useContext(CardContext);
  const latest = useRef(inspect);
  useLayoutEffect(() => { latest.current = inspect; });
  const pick = useCallback((request: PickRequest) => latest.current(request), []);
  const drill = useMemo<DrillApi>(() => (drills ? { filters: [], applied: {}, pick } : outerDrill), [drills, pick, outerDrill]);
  const card = useMemo<CardInfo>(() => (drills ? { id: 0, title, rows: true, off: false } : outerCard), [drills, title, outerCard]);
  return { drill, card };
}

/** The preview, and in its place the rows behind a mark pressed on it. */
export function PreviewDrill({ draft, children }: { draft: CardDraft; children: ReactNode }) {
  const { form, builder, filters, values } = draft;
  const { def, schema } = builder;
  const preview = usePreview();
  const [choice, setChoice] = useState<PickRequest | null>(null);
  const drills = !!def && !!schema.data && !draft.sqlNewerThanRun && !!draft.preview.result && def.breakdowns.length === 1
    && ['line', 'bar', 'area', 'pie', 'hbar'].includes(form.chart_type);
  const inspect = (request: PickRequest) => {
    const { column, value } = request.target;
    const detail = def && schema.data && drillQuestion(def, schema.data, column, value);
    setChoice(request);
    if (detail) preview.run(form.project_id, toPreviewBody(questionToPreview(detail), filters, values));
  };
  const { drill, card } = useMarkContext(drills, form.title, inspect);
  if (drills && choice) {
    const back = () => { setChoice(null); preview.reset(); };
    return <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>{t('builder.drill_rows')} · <bdi>{choice.target.value}</bdi></h3>
        <Button onClick={back}>{t('builder.drill_back')}</Button>
      </div>
      {preview.pending ? <Skeleton lines={5} /> : preview.error ? (
        <p role="alert">{readErrorMessage(preview.error)} <Button onClick={() => inspect(choice)}>{t('action.retry')}</Button></p>
      ) : preview.result ? <>
        <p className="text-label text-muted">{t('builder.first_rows')}</p>
        <DataTable result={preview.result} money={form.visual_config.money} />
      </> : <p role="alert">{t('builder.error_next')}</p>}
    </section>;
  }
  // Always both providers, so a preview that gains or loses its result is not mounted again.
  return <DrillContext value={drill}><CardContext value={card}>{children}</CardContext></DrillContext>;
}
