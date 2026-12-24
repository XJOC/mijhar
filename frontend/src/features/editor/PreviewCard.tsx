import { useId, type ReactNode } from 'react';

import type { ChartType, Layout } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { hasPeriod, useRetryFocus } from '../dashboards/AnalyticCard';
import { drawsBarList } from '../dashboards/charts/barLayout';
import { ChartSkeleton } from '../dashboards/charts/ChartSkeleton';
import { CardRenderFailed, CardSkeleton, STATE_ACTION } from '../dashboards/CardStates';
import { cardTools } from '../dashboards/cardTools';
import { useSubjectText } from '../questions/words';
import { ErrorBoundary } from '../dashboards/ErrorBoundary';
import { rowSpanClass, spanClass } from '../dashboards/grid';
import { formatRunTime } from '../dashboards/runTime';
import { WidgetBody } from '../dashboards/WidgetBody';
import { cellFrame } from '../dashboards/WidgetCard';
import { CardHeader } from '../dashboards/WidgetHeader';
import type { Preview } from './usePreview';
import type { WidgetForm } from './widgetInput';

interface PreviewCardProps {
  form: WidgetForm;
  preview: Preview;
  layout: Layout;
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
  /** Without the card tools: a question's page has none. */
  bare?: boolean;
}

/** `no_table` and `broken` hold the question back; `loading` is the schema still being read. */
export type BuilderCardState = 'no_table' | 'broken' | 'loading' | 'ready';

// The board's tools, drawn in the board's order but doing nothing here.
const INERT_TOOLS = cardTools({
  editTo: '',
  onRefresh: () => undefined,
  refreshing: false,
  fetching: false,
  onExport: () => undefined,
  exporting: false,
  forbidden: false,
});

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

function PreviewBody({ form, preview, filtered, onRun, builder, writesSql = true }: Omit<PreviewCardProps, 'layout' | 'stale' | 'capped' | 'bare'>) {
  const words = useSubjectText();
  const focus = useRetryFocus();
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
    return (
      <Message action={<Button className={STATE_ACTION} onClick={() => focus.retry(onRun)}>{t('editor.rerun')}</Button>}>
        {words(writesSql ? 'editor.card_failed' : 'build.card_failed')}
      </Message>
    );
  }
  if (preview.result === null) {
    if (form.visual_config.period) return <Message>{t('cardSafety.periodPreview')}</Message>;
    return <Message>{words(builder === undefined && writesSql ? 'editor.card_not_run' : 'builder.card_not_run')}</Message>;
  }
  if (!hasPeriod(form, preview.result) && preview.result.rows.length === 0) {
    return <Message>{filtered ? t('editor.empty_values') : t(builder === undefined ? 'widget.empty' : 'builder.card_empty')}</Message>;
  }
  return (
    <ErrorBoundary fallback={(reset) => <CardRenderFailed kind={kind} onRetry={() => focus.retry(reset)} />}>
      <WidgetBody widget={form} result={preview.result} onReady={focus.ready} />
    </ErrorBoundary>
  );
}

/** "معاينة 09:14:03": when the shown result arrived, and in warn when the SQL moved on since. */
function Stamp({ at, stale, capped }: { at: number; stale: boolean; capped: boolean }) {
  return (
    <span className={`text-label whitespace-nowrap ${stale ? 'text-warn' : 'text-muted'}`}>
      {t('editor.stamp')}{' '}
      <time dateTime={new Date(at).toISOString()} dir="ltr" className="font-mono text-mono-small">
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
export function PreviewCard({ form, preview, layout, filtered, stale, onRun, builder, capped = false, writesSql, bare = false }: PreviewCardProps) {
  const headingId = useId();
  const words = useSubjectText();
  const period = hasPeriod(form, preview.result);
  const unverifiable = period && (stale || !form.visual_config.period || !preview.result?.period ||
    form.chart_type !== 'kpi' || form.visual_config.kpi_mode !== 'series');
  const result = preview.pending || preview.error !== null || unverifiable || (builder && builder !== 'ready') ? null : preview.result;
  const compact = form.chart_type === 'kpi' || drawsBarList(form.chart_type, form.visual_config, result ?? undefined);
  const shownAt = result === null || (period && result !== preview.lastGood?.result) ? null : (preview.lastGood?.at ?? null);
  const stamp = shownAt === null ? null : <Stamp at={shownAt} stale={stale} capped={capped} />;
  const bleed = form.chart_type === 'table' && result !== null && result.rows.length > 0;
  return (
    <section
      aria-labelledby={headingId}
      className={`group @container relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-panel px-3.5 pt-3 pb-3.5 ${cellFrame(layout)} ${spanClass(form.width, form.chart_type)} ${rowSpanClass(form.height)}`}
    >
      <CardHeader
        title={form.title.trim() === '' ? words('widgets.new_title') : form.title}
        headingId={headingId}
        truncated={result?.truncated === true}
        compact={compact}
        stamp={stamp}
        tools={bare || period ? [] : INERT_TOOLS}
        inert
      />
      <div className={`flex min-h-0 flex-1 flex-col ${bleed ? '-mx-3.5 -mb-3.5 mt-2.5' : 'mt-1 overflow-auto'} ${stale && result !== null ? 'opacity-50' : ''}`}>
        <PreviewBody form={form} preview={{ ...preview, result }} filtered={filtered} onRun={onRun} {...(builder === undefined ? {} : { builder })} {...(writesSql === undefined ? {} : { writesSql })} />
      </div>
      {form.chart_type === 'kpi' && stamp !== null && <div className="mt-2">{stamp}</div>}
    </section>
  );
}
