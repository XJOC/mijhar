import type { UseQueryResult } from '@tanstack/react-query';
import { useId, useMemo } from 'react';

import type { FilterValues, Layout, QueryResult } from '../../api/types';
import { isCompactCard, isKpiLike, type QueryWidget } from './cardKind';
import { drawsBarList } from './charts/barLayout';
import { CardReceipt } from './CardReceipt';
import { CardEmpty, CardError, CardRenderFailed, CardSkeleton, type CardActions } from './CardStates';
import { CardContext, type CardInfo } from './drillContext';
import { ErrorBoundary } from './ErrorBoundary';
import { rowSpanClass, spanClass } from './grid';
import { headerPeriod } from './headerPeriod';
import { useCardExport } from './useCardExport';
import { useWidgetRun } from './useWidgetRun';
import { WidgetBody } from './WidgetBody';
import { Freshness, WidgetHeader } from './WidgetHeader';

interface WidgetCardProps {
  widget: QueryWidget;
  layout: Layout;
  filters: FilterValues;
  actions: CardActions;
  /** Set for admins when the card reads another project than its dashboard's. */
  projectName: string | null;
}

/** Seamed cells draw their seam as an outline over the 1px gap; spaced cells carry their own frame. */
export function cellFrame(layout: Layout): string {
  return layout === 'spaced' ? 'rounded-md border border-seam' : 'outline-1 outline-seam';
}

function CardBody({ widget, run, actions }: { widget: QueryWidget; run: UseQueryResult<QueryResult>; actions: CardActions }) {
  const kind = widget.chart_type;
  if (run.isPending) {
    return <CardSkeleton kind={kind} bars={drawsBarList(kind, widget.visual_config, undefined)} rows={widget.height} />;
  }
  if (run.isError) {
    return <CardError kind={kind} rows={widget.height} error={run.error} onRetry={() => void run.refetch()} actions={actions} />;
  }
  if (run.data.rows.length === 0) {
    return <CardEmpty kind={kind} rows={widget.height} actions={actions} />;
  }
  return (
    <ErrorBoundary fallback={(reset) => <CardRenderFailed kind={kind} onRetry={reset} />}>
      <WidgetBody widget={widget} result={run.data} stamp={<Freshness run={run} />} />
    </ErrorBoundary>
  );
}

/** One board cell: it runs on its own, so a slow or failing card leaves the others alone. */
export function WidgetCard({ widget, layout, filters, actions, projectName }: WidgetCardProps) {
  const run = useWidgetRun(widget.id, filters);
  const download = useCardExport(widget, filters);
  const headingId = useId();
  const off = widget.visual_config.click === 'off';
  const card = useMemo<CardInfo>(() => ({ id: widget.id, title: widget.title, rows: widget.rows === true, off }), [widget.id, widget.title, widget.rows, off]);
  const compact = isCompactCard(widget.chart_type, widget.visual_config, run.data);

  return (
    <section
      aria-labelledby={headingId}
      data-card={widget.id}
      className={`group @container relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-panel px-3.5 pt-3 pb-3.5 transition-colors duration-150 ease-standard hover:bg-cell-hover ${cellFrame(layout)} ${spanClass(widget.width, widget.chart_type)} ${rowSpanClass(widget.height, widget.chart_type)}`}
    >
      <WidgetHeader
        title={widget.title}
        headingId={headingId}
        run={run}
        onExport={download.startCsv}
        onExportXlsx={download.startXlsx}
        onExportPdf={download.startPdf}
        exporting={download.receipt?.kind === 'running'}
        editTo={actions.editTo}
        compact={compact}
        projectName={projectName}
        period={headerPeriod(widget.chart_type, widget.visual_config, run.data)}
      />
      {download.receipt !== null && (
        <CardReceipt receipt={download.receipt} onCancel={download.cancel} onRetry={download.retry} onClose={download.close} />
      )}
      {/* A table with rows bleeds to the cell's edges and scrolls itself; other content
          taller than the card scrolls inside it. */}
      <div className={`flex min-h-0 flex-1 flex-col ${widget.chart_type === 'table' && run.isSuccess && run.data.rows.length > 0 ? '-mx-3.5 -mb-3.5 mt-2.5' : 'mt-1 overflow-auto'}`}>
        <CardContext value={card}>
          <CardBody widget={widget} run={run} actions={actions} />
        </CardContext>
      </div>
      {isKpiLike(widget.chart_type) && run.isSuccess && (
        <div className="mt-2">
          <Freshness run={run} />
        </div>
      )}
    </section>
  );
}
