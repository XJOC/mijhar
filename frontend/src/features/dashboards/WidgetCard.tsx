import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import { useId, type MouseEvent } from 'react';

import type { FilterValues, Layout, QueryResult, Widget } from '../../api/types';
import { drawsBarList } from './charts/barLayout';
import { CardEmpty, CardError, CardRenderFailed, CardSkeleton, type CardActions } from './CardStates';
import { ErrorBoundary } from './ErrorBoundary';
import { exportWidgetCsv } from './exportCsv';
import { ExportNotice } from './ExportNotice';
import { rowSpanClass, spanClass } from './grid';
import { useWidgetRun } from './useWidgetRun';
import { WidgetBody } from './WidgetBody';
import { Freshness, WidgetHeader } from './WidgetHeader';

interface WidgetCardProps {
  widget: Widget;
  layout: Layout;
  filters: FilterValues;
  actions: CardActions;
  selected: boolean;
  /** Set for admins: a click on the cell selects it and shows its query. */
  onSelect?: (() => void) | undefined;
  /** Set for admins when the card reads another project than its dashboard's. */
  projectName: string | null;
}

/**
 * Seamed cells draw their seam as an outline over the 1px gap and mark
 * selection inside (DESIGN.md, Inset Selection Rule); spaced cells carry
 * their own frame and turn it to the accent. Below 1240px the inspector is a
 * sheet, so no cell shows as selected.
 */
export function cellFrame(layout: Layout, selected: boolean): string {
  if (layout === 'spaced') {
    return `rounded-md border ${selected ? 'border-accent max-sheet:border-seam' : 'border-seam'}`;
  }
  return `outline-1 outline-seam ${selected ? 'shadow-[inset_0_0_0_1px_var(--color-accent)] max-sheet:shadow-none' : ''}`;
}

function CardBody({ widget, run, actions }: { widget: Widget; run: UseQueryResult<QueryResult>; actions: CardActions }) {
  const kind = widget.chart_type;
  if (run.isPending) {
    return <CardSkeleton kind={kind} bars={drawsBarList(kind, widget.visual_config, undefined)} />;
  }
  if (run.isError) {
    return <CardError kind={kind} error={run.error} onRetry={() => void run.refetch()} actions={actions} />;
  }
  if (run.data.rows.length === 0) {
    return <CardEmpty kind={kind} actions={actions} />;
  }
  return (
    <ErrorBoundary fallback={(reset) => <CardRenderFailed kind={kind} onRetry={reset} />}>
      <WidgetBody widget={widget} result={run.data} stamp={<Freshness run={run} />} />
    </ErrorBoundary>
  );
}

/** One board cell: it runs on its own, so a slow or failing card leaves the others alone. */
export function WidgetCard({ widget, layout, filters, actions, selected, onSelect, projectName }: WidgetCardProps) {
  const run = useWidgetRun(widget.id, filters);
  const exported = useMutation({ mutationFn: () => exportWidgetCsv(widget, filters) });
  const headingId = useId();
  // A bar list shares the KPI's compact header.
  const compact = widget.chart_type === 'kpi' || drawsBarList(widget.chart_type, widget.visual_config, run.data);

  // Buttons and links inside the cell keep their own meaning, and so does the card's
  // menu, which sits over the page; a click anywhere else selects the cell.
  function selectFromCell(event: MouseEvent<HTMLElement>) {
    if (onSelect !== undefined && !(event.target instanceof Element && event.target.closest('a, button, input, select, [popover]'))) {
      onSelect();
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      data-selected={selected}
      onClick={selectFromCell}
      className={`group @container relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-panel px-3.5 pt-3 pb-3.5 transition-colors duration-150 ease-standard hover:bg-cell-hover ${onSelect === undefined ? '' : 'cursor-pointer'} ${cellFrame(layout, selected)} ${spanClass(widget.width, widget.chart_type)} ${rowSpanClass(widget.height)}`}
    >
      <WidgetHeader
        title={widget.title}
        headingId={headingId}
        run={run}
        onExport={() => exported.mutate()}
        exporting={exported.isPending}
        onShowSql={actions.onShowSql}
        compact={compact}
        selected={selected}
        projectName={projectName}
      />
      <ExportNotice exported={exported} />
      {/* A table with rows bleeds to the cell's edges and scrolls itself; other content
          taller than the card scrolls inside it. */}
      <div className={`flex min-h-0 flex-1 flex-col ${widget.chart_type === 'table' && run.isSuccess && run.data.rows.length > 0 ? '-mx-3.5 -mb-3.5 mt-2.5' : 'mt-1 overflow-auto'}`}>
        <CardBody widget={widget} run={run} actions={actions} />
      </div>
      {widget.chart_type === 'kpi' && run.isSuccess && (
        <div className="mt-2">
          <Freshness run={run} />
        </div>
      )}
    </section>
  );
}
