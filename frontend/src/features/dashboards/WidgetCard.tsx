import type { UseQueryResult } from '@tanstack/react-query';
import { lazy, Suspense, useId, useMemo, useState, type ReactNode } from 'react';

import type { FilterValues, Layout, QueryResult } from '../../api/types';
import { t } from '../../i18n';
import { LazySaveAsQuestion } from '../questions/lazyDialogs';
import { newAlertPath } from './alertLinks';
import { accessRefused, cardState, isPrivateCard, keptAnswer } from './AnalyticCard';
import { CardBody, type CardFace } from './CardBody';
import { isCompactCard, type QueryWidget } from './cardKind';
import { CardReceipt } from './CardReceipt';
import type { CardActions } from './CardStates';
import { cardTools, type CardToolState } from './cardTools';
import { CardContext, type CardInfo } from './drillContext';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import type { Cell } from './arrange/placement';
import { cellFrame, cellRoom, growsOnPhone, placedProps, rowSpanClass, spanClass } from './grid';
import { headerPeriod } from './headerPeriod';
import { useCardExport } from './useCardExport';
import { FOUND_RING } from './useCardFocus';
import { useWidgetRun } from './useWidgetRun';
import { WidgetHeader } from './WidgetHeader';

// The large view loads the first time someone opens a card.
const EnlargedCard = lazy(() => import('./EnlargedCard'));

interface WidgetCardProps {
  widget: QueryWidget;
  layout: Layout;
  filters: FilterValues;
  actions: CardActions;
  alertsAllowed?: boolean;
  /** Set for admins when the card reads another project than its dashboard's. */
  databaseName: string | null;
  /** The card's saved cell on an arranged tab. */
  place?: Cell | undefined;
  /** The number that leads the board, on the brand's colour. */
  lead?: boolean;
  /** Nothing stands beside it on a phone, so it takes the row. */
  alone?: boolean;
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
  lead?: boolean;
  alone?: boolean;
}

// How large a figure may grow in a cell of one, two or three rows (`--figure-max`); one row is the drawing's own default.
const FIGURE_ROOM = ['', '', 'phone:[--figure-max:176px]', 'phone:[--figure-max:200px]'] as const;
// A small number that a phone gives the whole row is written as large as those that share one, so it does not outrank them.
const ALONE_FIGURE = 'max-phone:[--figure-max:9cqi]';

/** The cell itself, from the card's run to its states: shared by the board and the public page. */
export function CardCell({ widget, layout, run, actions, info, header, receipt = null, place, lead = false, alone = false }: CardCellProps) {
  const headingId = useId();
  const { result } = cardState(widget, run, actions.keepsStale);
  const compact = isCompactCard(widget.chart_type, widget.visual_config, result);
  const placed = placedProps(place);
  const table = widget.chart_type === 'table' && result !== undefined && result.rows.length > 0;

  return (
    <section
      aria-labelledby={headingId}
      data-card={widget.id}
      data-lead={lead ? '' : undefined}
      style={placed.style}
      className={`group/card ${placed.className} ${growsOnPhone(widget) ? '' : 'max-phone:[contain:size]'} @container relative flex min-h-0 min-w-0 flex-col overflow-hidden ${lead ? 'bg-field' : 'bg-panel'} ${FIGURE_ROOM[widget.height] ?? ''} ${alone && !lead ? ALONE_FIGURE : ''} ${cellRoom(layout)} ${FOUND_RING} ${cellFrame(layout)} ${spanClass(widget.width, widget.chart_type, widget.visual_config, alone)} ${rowSpanClass(widget.height, widget.chart_type)}`}
    >
      {header(headingId, compact)}
      {receipt}
      {/* The body reaches the cell's edges: a table with rows fills it and scrolls itself, a trend runs to its foot,
          and other content taller than the card scrolls inside it. */}
      <div className={`-mx-(--cell-x) -mb-(--cell-b) flex min-h-0 flex-1 flex-col ${lead ? 'on-field' : ''} ${table ? 'mt-2.5' : 'overflow-auto px-(--cell-x) pt-1 pb-(--cell-b)'}`}>
        <CardContext value={info}>
          <CardBody widget={widget} run={run} actions={actions} />
        </CardContext>
      </div>
    </section>
  );
}

/** The bell's entry, for an admin on a card that has the server's alert counts (a viewer's dashboard carries none). */
function alertEntry(widget: QueryWidget, filters: FilterValues): CardToolState['alert'] {
  if (widget.alerts === undefined || widget.visual_config.pivot_levels !== undefined) {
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

/**
 * The card's run and what may be done with it; the header and the large view name the same actions. A shared amount or
 * a comparison of periods stays on the screen: no file, no copy as a question, no alert.
 */
function useCard({ widget, filters, actions, alertsAllowed }: Pick<WidgetCardProps, 'widget' | 'filters' | 'actions'> & { alertsAllowed: boolean }) {
  const privateCard = isPrivateCard(widget);
  const run = useWidgetRun(widget.id, filters, privateCard ? widget : undefined);
  const restricted = privateCard || run.data?.period !== undefined;
  const hideSource = widget.shared_metric === true || (restricted && (!run.isEnabled || accessRefused(run)));
  const download = useCardExport(widget, filters, run.data);
  const [saving, setSaving] = useState(false);
  const canSave = !restricted && actions.savable === true;
  const tools = cardTools({
    editTo: hideSource ? undefined : actions.editTo,
    locked: hideSource ? undefined : actions.locked,
    questionTo: restricted ? undefined : actions.questionTo,
    onSave: canSave ? () => setSaving(true) : undefined,
    onRefresh: () => void run.refetch(),
    refreshing: run.isRefetching,
    fetching: !run.isEnabled || run.fetchStatus !== 'idle',
    onExport: download?.startCsv,
    onExportXlsx: download?.startXlsx,
    onExportPdf: download?.startPdf,
    exporting: download?.receipt?.kind === 'running',
    forbidden: accessRefused(run),
    alert: alertsAllowed && !restricted ? alertEntry(widget, filters) : undefined,
  });
  const receipt = download?.receipt && <CardReceipt receipt={download.receipt} onCancel={download.cancel} onRetry={download.retry} onClose={download.close} />;
  return { run, restricted, hideSource, tools, receipt, saving: saving && canSave, setSaving };
}

/** One board cell: it runs on its own, so a slow or failing card leaves the others alone. */
export function WidgetCard({ widget, layout, filters, actions: given, alertsAllowed = false, databaseName, place, lead = false, alone = false }: WidgetCardProps) {
  const actions = useMemo<CardActions>(() => ({ ...given, keepsStale: true }), [given]);
  const { run, restricted, hideSource, tools, receipt, saving, setSaving } = useCard({ widget, filters, actions, alertsAllowed });
  const off = restricted || widget.visual_config.pivot_levels !== undefined || widget.visual_config.click === 'off';
  const info = useMemo<CardInfo>(() => ({ id: widget.id, title: widget.title, rows: widget.rows === true, off }), [widget.id, widget.title, widget.rows, off]);
  // A comparison of periods names its own two.
  const answered = run.isSuccess || keptAnswer(widget, run);
  const drawn = restricted || !answered ? undefined : run.data;
  const period = useMemo(() => headerPeriod(widget.chart_type, widget.visual_config, drawn), [widget.chart_type, widget.visual_config, drawn]);
  const [large, setLarge] = useState(false);

  return (
    <CardCell
      widget={widget}
      layout={layout}
      run={run}
      actions={actions}
      info={info}
      place={place}
      lead={lead}
      alone={alone}
      header={(headingId, compact) => (
        <WidgetHeader
          lead={lead}
          title={widget.title}
          headingId={headingId}
          run={run}
          answered={answered}
          tools={tools}
          onEnlarge={() => setLarge(true)}
          saved={!restricted && widget.question !== undefined && widget.question !== null}
          compact={compact}
          databaseName={hideSource ? null : databaseName}
          period={period}
        />
      )}
      receipt={
        <>
          {receipt}
          {saving && <LazySaveAsQuestion widget={widget} onClose={() => setSaving(false)} />}
          {large && (
            <ErrorBoundary fallback={() => <FailureNotice message={t('dashboard.load_failed')} onRetry={() => window.location.reload()} />}>
              <Suspense fallback={null}>
                <EnlargedCard widget={widget} layout={layout} run={run} actions={actions} info={info} tools={tools} period={period} receipt={receipt} onClose={() => setLarge(false)} />
              </Suspense>
            </ErrorBoundary>
          )}
        </>
      }
    />
  );
}
