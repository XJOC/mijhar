import { useId, type ReactNode } from 'react';

import type { ChartType, Layout } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { drawsBarList } from '../dashboards/charts/barLayout';
import { ChartSkeleton } from '../dashboards/charts/ChartSkeleton';
import { CardRenderFailed, CardSkeleton } from '../dashboards/CardStates';
import { useSubjectText } from '../questions/words';
import { ErrorBoundary } from '../dashboards/ErrorBoundary';
import { cellFrame, cellRoom, rowSpanClass, spanClass } from '../dashboards/grid';
import { headerPeriod } from '../dashboards/headerPeriod';
import { formatRunTime } from '../dashboards/runTime';
import { WidgetBody } from '../dashboards/WidgetBody';
import { CardHeader } from '../dashboards/WidgetHeader';
import { RunFailure } from './RunFailure';
import type { Preview } from './usePreview';
import type { WidgetForm } from './widgetInput';

interface PreviewCardProps {
  form: WidgetForm;
  preview: Preview;
  layout: Layout;
  /** The card stands on the brand's colour. */
  lead: boolean;
  /** Some trial filter value is set, so an empty result may be down to the values. */
  filtered: boolean;
  /** The SQL changed after this result: the stamp warns and the body dims. */
  stale: boolean;
  onRun: () => void;
  /** Set for a builder card: what its question allows the card to show before and instead of a result. */
  builder?: BuilderCardState;
  /** The preview shows the first 100 rows of a question with no summary, and the stamp says so. */
  capped?: boolean;
  /** False with looks alone, whose card is never told about a query. */
  writesSql?: boolean;
  /** Alone on the desk's stage: no cell of its own, and no title over what the head already names. */
  stage?: boolean;
  /** On the stage, an empty answer offers to drop the question's last condition. */
  onDropCondition?: (() => void) | undefined;
}

/** `no_table` and `broken` hold the question back; `loading` is the schema still being read. */
export type BuilderCardState = 'no_table' | 'broken' | 'loading' | 'ready';

// The loading shapes of these types are their own (charts.md, "Four states").
const NEW_TYPES: readonly ChartType[] = ['progress', 'gauge', 'hbar', 'funnel', 'combo', 'pivot', 'waterfall', 'sankey', 'map'];

function Message({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-start justify-center gap-2.5">
      <p className="max-w-[46ch] text-control text-ink-2 text-pretty">{children}</p>
      {action}
    </div>
  );
}

function PreviewBody({ form, preview, filtered, onRun, builder, writesSql = true, stage = false, onDropCondition }: Omit<PreviewCardProps, 'layout' | 'lead' | 'stale' | 'capped'>) {
  const words = useSubjectText();
  const kind = form.chart_type;
  if (builder === 'no_table') {
    return <Message>{words('builder.card_no_table')}</Message>;
  }
  if (builder === 'broken') {
    return <Message>{t('builder.card_broken')}</Message>;
  }
  if (preview.pending || builder === 'loading') {
    return NEW_TYPES.includes(kind) ? <ChartSkeleton kind={kind} /> : <CardSkeleton kind={kind} bars={drawsBarList(kind, form.visual_config, undefined)} />;
  }
  if (preview.error !== null) {
    if (stage) return <RunFailure error={preview.error} onRerun={onRun} />;
    return (
      <Message action={<Button onClick={onRun}>{t('editor.rerun')}</Button>}>
        {words(builder === undefined && writesSql ? 'editor.card_failed' : 'build.card_failed')}
      </Message>
    );
  }
  if (preview.result === null) {
    return <Message>{words(builder === undefined && writesSql ? 'editor.card_not_run' : 'builder.card_not_run')}</Message>;
  }
  if (preview.result.rows.length === 0) {
    const empty = filtered ? t('editor.empty_values') : t(builder === undefined ? 'widget.empty' : 'builder.card_empty');
    return stage ? <EmptyStage onDropCondition={onDropCondition}>{empty}</EmptyStage> : <Message>{empty}</Message>;
  }
  return (
    <ErrorBoundary fallback={(reset) => <CardRenderFailed kind={kind} onRetry={reset} />}>
      <WidgetBody widget={form} result={preview.result} />
    </ErrorBoundary>
  );
}

/** An empty answer on the stage: said in the middle of it, with the way out. */
function EmptyStage({ children, onDropCondition }: { children: ReactNode; onDropCondition: (() => void) | undefined }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
      <p className="max-w-[46ch] text-title text-ink-2 text-pretty">{children}</p>
      {onDropCondition && <Button onClick={onDropCondition} className="max-phone:h-11">{t('desk.drop_condition')}</Button>}
    </div>
  );
}

/** "معاينة 09:14:03": when the shown result arrived, and in warn when the SQL moved on since. */
function Stamp({ at, stale, capped }: { at: number; stale: boolean; capped: boolean }) {
  return (
    <span className={`text-label whitespace-nowrap ${stale ? 'text-warn' : 'text-muted'}`}>
      {t('editor.stamp')}{' '}
      <time dateTime={new Date(at).toISOString()} dir="ltr" className="font-figure text-figure-small">
        {formatRunTime(at)}
      </time>
      {capped && `${t('list.comma')} ${t('builder.first_rows')}`}
      {stale && `${t('list.comma')} ${t('editor.before_edit')}`}
    </span>
  );
}

/**
 * The card as the board draws it, from the board's own parts, with the
 * preview's result in place of the card's run (DESIGN.md, Card editor: Preview).
 */
export function PreviewCard({ form, preview, layout, lead, filtered, stale, onRun, builder, capped = false, writesSql, stage = false, onDropCondition }: PreviewCardProps) {
  const headingId = useId();
  const words = useSubjectText();
  const result = preview.pending || preview.error !== null ? null : preview.result;
  const compact = form.chart_type === 'kpi' || drawsBarList(form.chart_type, form.visual_config, result ?? undefined);
  const shownAt = result === null ? null : (preview.lastGood?.at ?? null);
  const stamp = shownAt === null ? null : <Stamp at={shownAt} stale={stale} capped={capped} />;
  const bleed = form.chart_type === 'table' && result !== null && result.rows.length > 0;
  const period = headerPeriod(form.chart_type, form.visual_config, result ?? undefined);
  const title = form.title.trim() === '' ? words('widgets.new_title') : form.title;
  const body = (
    <PreviewBody stage={stage} onDropCondition={onDropCondition} form={form} preview={preview} filtered={filtered} onRun={onRun} {...(builder === undefined ? {} : { builder })} {...(writesSql === undefined ? {} : { writesSql })} />
  );
  const dim = stale && result !== null ? 'opacity-50' : '';
  if (stage) {
    // A chart needs a height to draw in; a figure and a table take what their content needs on a phone.
    const tall = form.chart_type === 'kpi' || form.chart_type === 'table' ? '' : 'max-phone:h-80 max-phone:flex-none';
    return (
      <section aria-labelledby={headingId} className="@container relative flex min-h-0 min-w-0 flex-1 flex-col max-phone:flex-none">
        <h2 id={headingId} className="sr-only">{title}</h2>
        {period !== null && <p className="text-label text-muted">{period}</p>}
        {result?.truncated === true && <p className="text-label text-warn">{t('widget.truncated')}</p>}
        {capped && result !== null && <p className="text-label text-muted">{t('builder.first_rows')}</p>}
        <div className={`flex min-h-0 flex-1 flex-col ${form.chart_type === 'kpi' ? 'justify-center' : 'overflow-auto max-phone:overflow-visible'} ${tall} ${dim}`}>{body}</div>
      </section>
    );
  }
  return (
    <section
      aria-labelledby={headingId}
      data-lead={lead ? '' : undefined}
      className={`group @container relative flex min-h-0 min-w-0 flex-col overflow-hidden ${lead ? 'bg-field' : 'bg-panel'} ${cellRoom(layout)} ${cellFrame(layout)} ${spanClass(form.width, form.chart_type)} ${rowSpanClass(form.height)}`}
    >
      <CardHeader
        title={title}
        headingId={headingId}
        truncated={result?.truncated === true}
        compact={compact}
        period={period}
        lead={lead}
        stamp={stamp}
        // A preview's card does nothing, and tools that take the title's room would only push it to two lines.
        tools={[]}
        inert
      />
      <div className={`flex min-h-0 flex-1 flex-col -mx-(--cell-x) -mb-(--cell-b) ${lead ? 'on-field' : ''} ${bleed ? 'mt-2.5' : 'overflow-auto px-(--cell-x) pt-1 pb-(--cell-b)'} ${dim}`}>{body}</div>
    </section>
  );
}
