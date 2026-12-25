import type { ReactNode } from 'react';

import type { ChartType } from '../../api/types';
import { Button } from '../../components/Button';
import { t, type MessageKey } from '../../i18n';
import { hasPeriod, useRetryFocus } from '../dashboards/AnalyticCard';
import { CardRenderFailed, CardSkeleton, STATE_ACTION } from '../dashboards/CardStates';
import { drawsBarList } from '../dashboards/charts/barLayout';
import { ChartSkeleton } from '../dashboards/charts/ChartSkeleton';
import { ErrorBoundary } from '../dashboards/ErrorBoundary';
import { WidgetBody } from '../dashboards/WidgetBody';
import { useSubjectText } from '../questions/words';
import { RunButton } from './RunButton';
import { RunFailure } from './RunFailure';
import type { Preview } from './usePreview';
import type { WidgetForm } from './widgetInput';

/** `no_table` and `broken` hold the question back; `loading` is the schema still being read. */
export type BuilderCardState = 'no_table' | 'broken' | 'loading' | 'ready';

export interface PreviewBodyProps {
  form: WidgetForm;
  preview: Preview;
  /** Some trial filter value is set, so an empty result may be down to the values. */
  filtered: boolean;
  /** Offered with a failed run; absent where the screen offers it already. */
  onRun?: (() => void) | undefined;
  /** Set for a builder card: what its question allows the card to show before and instead of a result. */
  builder?: BuilderCardState | undefined;
  /** False with looks alone, whose card is never told about a query. */
  writesSql?: boolean | undefined;
  /** Alone on the desk's stage, where a failure says its reason and nothing is said twice. */
  stage?: boolean;
  /** Why the question does not run by itself; on the stage its run stands under the reason. */
  waiting?: MessageKey | null;
  /** On the stage, an empty answer offers to drop the question's last condition. */
  onDropCondition?: (() => void) | undefined;
}

// The loading shapes of these types are their own (charts.md, "Four states").
const NEW_TYPES: readonly ChartType[] = ['progress', 'gauge', 'hbar', 'funnel', 'combo', 'pivot', 'waterfall', 'sankey', 'map'];

interface MessageProps {
  /** Alone on the stage: larger, and in the middle of it. */
  stage: boolean;
  children: ReactNode;
  action?: ReactNode;
}

function Message({ stage, children, action }: MessageProps) {
  return (
    // A phone's stage starts low on the screen, so there it is said at the top.
    <div className={`flex flex-1 flex-col justify-center ${stage ? 'items-center gap-4 py-8 text-center max-phone:justify-start max-phone:py-5' : 'items-start gap-2.5'}`}>
      <p className={`max-w-[46ch] text-ink-2 text-pretty ${stage ? 'text-title' : 'text-control'}`}>{children}</p>
      {action}
    </div>
  );
}

/** What stands in the previewed card: its drawing, or why there is none. */
export function PreviewBody({ form, preview, filtered, onRun, builder, writesSql = true, stage = false, waiting = null, onDropCondition }: PreviewBodyProps) {
  const words = useSubjectText();
  const focus = useRetryFocus();
  const kind = form.chart_type;
  if (builder === 'no_table') {
    return <Message stage={stage}>{words('builder.card_no_table')}</Message>;
  }
  if (builder === 'broken') {
    return <Message stage={stage}>{t('builder.card_broken')}</Message>;
  }
  if (preview.pending || builder === 'loading') {
    return NEW_TYPES.includes(kind) ? <ChartSkeleton kind={kind} /> : <CardSkeleton kind={kind} bars={drawsBarList(kind, form.visual_config, undefined)} />;
  }
  if (preview.error !== null) {
    if (stage && onRun) return <RunFailure error={preview.error} leads={builder !== undefined} onRerun={() => focus.retry(onRun)} />;
    return (
      <Message stage={stage} action={onRun && <Button className={STATE_ACTION} onClick={() => focus.retry(onRun)}>{t('editor.rerun')}</Button>}>
        {words(builder === undefined && writesSql ? 'editor.card_failed' : 'build.card_failed')}
      </Message>
    );
  }
  if (preview.result === null) {
    if (form.visual_config.period) return <Message stage={stage}>{t('cardSafety.periodPreview')}</Message>;
    if (stage && waiting !== null && onRun) return <Message stage action={<RunButton primary pending={false} onRun={() => focus.retry(onRun)} className="min-h-11" />}>{t(waiting)}</Message>;
    return <Message stage={stage}>{words(builder === undefined && writesSql ? 'editor.card_not_run' : 'builder.card_not_run')}</Message>;
  }
  if (!hasPeriod(form, preview.result) && preview.result.rows.length === 0) {
    const empty = filtered ? t('editor.empty_values') : t(builder === undefined ? 'widget.empty' : 'builder.card_empty');
    const drop = stage && onDropCondition && <Button onClick={onDropCondition} className="max-phone:h-11">{t('desk.drop_condition')}</Button>;
    return <Message stage={stage} action={drop}>{empty}</Message>;
  }
  return (
    <ErrorBoundary fallback={(reset) => <CardRenderFailed kind={kind} onRetry={() => focus.retry(reset)} />}>
      <WidgetBody widget={form} result={preview.result} onReady={focus.ready} />
    </ErrorBoundary>
  );
}
