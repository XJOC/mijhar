import type { UseQueryResult } from '@tanstack/react-query';
import { lazy, Suspense, useId, useMemo, useState, type ReactNode } from 'react';

import { isForbidden } from '../../api/errors';
import type { FilterValues, Layout, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { LazySaveAsQuestion } from '../questions/lazyDialogs';
import { newAlertPath } from './alertLinks';
import { CardBody, type CardFace } from './CardBody';
import { isCompactCard, isKpiLike, type QueryWidget } from './cardKind';
import { CardReceipt } from './CardReceipt';
import type { CardActions } from './CardStates';
import { cardTools, type CardToolState } from './cardTools';
import { CardContext, type CardInfo } from './drillContext';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import type { Cell } from './arrange/placement';
import { growsOnPhone, placedProps, rowSpanClass, spanClass } from './grid';
import { headerPeriod } from './headerPeriod';
import { useCardExport } from './useCardExport';
import { FOUND_RING } from './useCardFocus';
import { useWidgetRun } from './useWidgetRun';
import { Freshness, WidgetHeader } from './WidgetHeader';

// The large view loads the first time someone opens a card.
const EnlargedCard = lazy(() => import('./EnlargedCard'));

interface WidgetCardProps {
  widget: QueryWidget;
  layout: Layout;
  filters: FilterValues;
  actions: CardActions;
  /** Set for admins when the card reads another project than its dashboard's. */
  databaseName: string | null;
  /** The card's saved cell on an arranged tab. */
  place?: Cell | undefined;
}

/** Seamed cells draw their seam as an outline over the 1px gap; spaced cells carry their own frame. */
export function cellFrame(layout: Layout): string {
  return layout === 'spaced' ? 'rounded-sheet border border-seam data-found:outline-0' : 'outline-1 outline-seam';
}

interface CardCellProps {
  widget: CardFace;
  layout: Layout;
  run: UseQueryResult<QueryResult>;
  actions: CardActions;
  /** What a click on a mark may do; a card with `off` set draws marks that do nothing. */
  info: CardInfo;
  /** The header, with or without tools: the board's has them, a public page's has none. */
  header: (headingId: string, compact: boolean) => ReactNode;
  /** The strip under the header, such as a download's receipt. */
  receipt?: ReactNode;
  /** The card's saved cell on an arranged tab; without one it flows. */
  place?: Cell | undefined;
}

/** The cell itself, from the card's run to its states: shared by the board and the public page. */
export function CardCell({ widget, layout, run, actions, info, header, receipt = null, place }: CardCellProps) {
  const headingId = useId();
  const compact = isCompactCard(widget.chart_type, widget.visual_config, run.data);
  const placed = placedProps(place);

  return (
    <section
      aria-labelledby={headingId}
      data-card={widget.id}
      style={placed.style}
      className={`${placed.className} ${growsOnPhone(widget) ? '' : 'max-phone:[contain:size]'} @container relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-panel px-4 pt-3 pb-3.5 max-phone:px-3 transition-colors duration-150 ease-standard hover:bg-cell-hover ${FOUND_RING} ${cellFrame(layout)} ${spanClass(widget.width, widget.chart_type)} ${rowSpanClass(widget.height, widget.chart_type)}`}
    >
      {header(headingId, compact)}
      {receipt}
      {/* A table with rows bleeds to the cell's edges and scrolls itself; other content
          taller than the card scrolls inside it. */}
      <div className={`flex min-h-0 flex-1 flex-col ${widget.chart_type === 'table' && run.isSuccess && run.data.rows.length > 0 ? '-mx-4 -mb-3.5 mt-2.5 max-phone:-mx-3' : 'mt-1 overflow-auto'}`}>
        <CardContext value={info}>
          <CardBody widget={widget} run={run} actions={actions} />
        </CardContext>
      </div>
      {isKpiLike(widget.chart_type) && run.isSuccess && (
        <div className="mt-2 text-label max-phone:hidden">
          <Freshness run={run} />
        </div>
      )}
    </section>
  );
}

/** The bell's entry, for an admin on a card that has the server's alert counts (a viewer's dashboard carries none). */
function alertEntry(widget: QueryWidget, filters: FilterValues): CardToolState['alert'] {
  if (widget.alerts === undefined) {
    return undefined;
  }
  const filtered = Object.values(filters).some((values) => values.length > 0);
  return {
    widgetId: widget.id,
    cardTitle: widget.title,
    summary: widget.alerts,
    newTo: newAlertPath(widget, filters),
    filtersNote: filtered ? t('alert.bell_filters') : t('alert.bell_no_filters'),
  };
}

/** The card's actions, from its run and its download; the header and the large view name the same ones. */
function toolsOf(widget: QueryWidget, filters: FilterValues, actions: CardActions, run: UseQueryResult<QueryResult>, download: ReturnType<typeof useCardExport>, onSave: () => void) {
  return cardTools({
    editTo: actions.editTo,
    locked: actions.locked,
    questionTo: actions.questionTo,
    onSave: actions.savable === true ? onSave : undefined,
    onRefresh: () => void run.refetch(),
    refreshing: run.isRefetching,
    fetching: run.isFetching,
    onExport: download.startCsv,
    onExportXlsx: download.startXlsx,
    onExportPdf: download.startPdf,
    exporting: download.receipt?.kind === 'running',
    forbidden: run.isError && isForbidden(run.error),
    alert: alertEntry(widget, filters),
  });
}

/** One board cell: it runs on its own, so a slow or failing card leaves the others alone. */
export function WidgetCard({ widget, layout, filters, actions, databaseName, place }: WidgetCardProps) {
  const run = useWidgetRun(widget.id, filters);
  const download = useCardExport(widget, filters);
  const off = widget.visual_config.click === 'off';
  const info = useMemo<CardInfo>(() => ({ id: widget.id, title: widget.title, rows: widget.rows === true, off }), [widget.id, widget.title, widget.rows, off]);
  const [saving, setSaving] = useState(false);
  const [large, setLarge] = useState(false);
  const tools = toolsOf(widget, filters, actions, run, download, () => setSaving(true));
  const receipt = download.receipt !== null && <CardReceipt receipt={download.receipt} onCancel={download.cancel} onRetry={download.retry} onClose={download.close} />;

  return (
    <CardCell
      widget={widget}
      layout={layout}
      run={run}
      actions={actions}
      info={info}
      place={place}
      header={(headingId, compact) => (
        <WidgetHeader
          title={widget.title}
          headingId={headingId}
          run={run}
          tools={tools}
          onEnlarge={() => setLarge(true)}
          saved={widget.question !== undefined && widget.question !== null}
          compact={compact}
          databaseName={databaseName}
          period={headerPeriod(widget.chart_type, widget.visual_config, run.data)}
        />
      )}
      receipt={
        <>
          {receipt}
          {saving && <LazySaveAsQuestion widget={widget} onClose={() => setSaving(false)} />}
          {large && (
            <ErrorBoundary fallback={() => <FailureNotice message={t('dashboard.load_failed')} onRetry={() => window.location.reload()} />}>
              <Suspense fallback={null}>
                <EnlargedCard widget={widget} layout={layout} run={run} actions={actions} info={info} tools={tools} receipt={receipt} onClose={() => setLarge(false)} />
              </Suspense>
            </ErrorBoundary>
          )}
        </>
      }
    />
  );
}
