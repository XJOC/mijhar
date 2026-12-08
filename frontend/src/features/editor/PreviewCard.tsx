import { useId, type ReactNode } from 'react';

import type { ChartType, Layout } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { drawsBarList } from '../dashboards/charts/barLayout';
import { ChartSkeleton } from '../dashboards/charts/ChartSkeleton';
import { CardRenderFailed, CardSkeleton } from '../dashboards/CardStates';
import { cardTools } from '../dashboards/cardTools';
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
}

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
const NEW_TYPES: readonly ChartType[] = ['progress', 'gauge', 'hbar', 'funnel', 'combo'];

function Message({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-start justify-center gap-2.5">
      <p className="max-w-[46ch] text-control text-ink-2 text-pretty">{children}</p>
      {action}
    </div>
  );
}

function PreviewBody({ form, preview, filtered, onRun }: Omit<PreviewCardProps, 'layout' | 'stale'>) {
  const kind = form.chart_type;
  if (preview.pending) {
    return NEW_TYPES.includes(kind) ? <ChartSkeleton kind={kind} /> : <CardSkeleton kind={kind} bars={drawsBarList(kind, form.visual_config, undefined)} />;
  }
  if (preview.error !== null) {
    return (
      <Message action={<Button onClick={onRun}>{t('editor.rerun')}</Button>}>
        {t('editor.card_failed')}
      </Message>
    );
  }
  if (preview.result === null) {
    return <Message>{t('editor.card_not_run')}</Message>;
  }
  if (preview.result.rows.length === 0) {
    return <Message>{filtered ? t('editor.empty_values') : t('widget.empty')}</Message>;
  }
  return (
    <ErrorBoundary fallback={(reset) => <CardRenderFailed kind={kind} onRetry={reset} />}>
      <WidgetBody widget={form} result={preview.result} />
    </ErrorBoundary>
  );
}

/** "معاينة 09:14:03": when the shown result arrived, and in warn when the SQL moved on since. */
function Stamp({ at, stale }: { at: number; stale: boolean }) {
  return (
    <span className={`text-label whitespace-nowrap ${stale ? 'text-warn' : 'text-muted'}`}>
      {t('editor.stamp')}{' '}
      <time dateTime={new Date(at).toISOString()} dir="ltr" className="font-mono text-mono-small">
        {formatRunTime(at)}
      </time>
      {stale && `${t('list.comma')} ${t('editor.before_edit')}`}
    </span>
  );
}

/**
 * The card as the board draws it, from the board's own parts, with the
 * preview's result in place of the card's run (DESIGN.md, Card editor: Preview).
 */
export function PreviewCard({ form, preview, layout, filtered, stale, onRun }: PreviewCardProps) {
  const headingId = useId();
  const result = preview.pending || preview.error !== null ? null : preview.result;
  const compact = form.chart_type === 'kpi' || drawsBarList(form.chart_type, form.visual_config, result ?? undefined);
  const shownAt = result === null ? null : (preview.lastGood?.at ?? null);
  const stamp = shownAt === null ? null : <Stamp at={shownAt} stale={stale} />;
  const bleed = form.chart_type === 'table' && result !== null && result.rows.length > 0;
  return (
    <section
      aria-labelledby={headingId}
      className={`group @container relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-panel px-3.5 pt-3 pb-3.5 ${cellFrame(layout)} ${spanClass(form.width, form.chart_type)} ${rowSpanClass(form.height)}`}
    >
      <CardHeader
        title={form.title.trim() === '' ? t('widgets.new_title') : form.title}
        headingId={headingId}
        truncated={result?.truncated === true}
        compact={compact}
        stamp={stamp}
        tools={INERT_TOOLS}
        inert
      />
      <div className={`flex min-h-0 flex-1 flex-col ${bleed ? '-mx-3.5 -mb-3.5 mt-2.5' : 'mt-1 overflow-auto'} ${stale && result !== null ? 'opacity-50' : ''}`}>
        <PreviewBody form={form} preview={preview} filtered={filtered} onRun={onRun} />
      </div>
      {form.chart_type === 'kpi' && stamp !== null && <div className="mt-2">{stamp}</div>}
    </section>
  );
}
