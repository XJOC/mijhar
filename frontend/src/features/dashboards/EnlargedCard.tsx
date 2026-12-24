import type { UseQueryResult } from '@tanstack/react-query';
import { useContext, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link, useSearchParams } from 'react-router';

import type { Layout, QueryResult } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { Segmented } from '../export/Segmented';
import { filtersSummary } from '../export/summary';
import { CardBody, type CardFace } from './CardBody';
import { CardMenu } from './CardMenu';
import type { CardActions } from './CardStates';
import { NAMED_ACTION, type CardTool } from './cardTools';
import { DownloadMenu } from './DownloadMenu';
import { CardContext, DrillContext, type CardInfo } from './drillContext';
import { DrillNote } from './DrillNote';
import { DrillProvider } from './DrillProvider';
import { writeFilterValues } from './filters';
import { MarkTable } from './MarkTable';
import { Freshness } from './WidgetHeader';

interface EnlargedCardProps {
  widget: CardFace & { dashboard_id: number };
  layout: Layout;
  /** The board's own run of the card: what is drawn here was already asked for. */
  run: UseQueryResult<QueryResult>;
  actions: CardActions;
  info: CardInfo;
  tools: CardTool[];
  /** What the board's header says after the title. */
  period: string | null;
  /** How a download went. */
  receipt: ReactNode;
  onClose: () => void;
}

type View = 'chart' | 'table';

/** One figure and its comparison: there is no table behind it worth a switch. */
function isLoneFigure(widget: CardFace): boolean {
  return widget.chart_type === 'kpi' && widget.visual_config.kpi_mode !== 'series';
}

/** A mark here filters the dashboard as on the board. Its menu must be inside the dialog to be reachable. */
function StageDrill({ dashboardId, children }: { dashboardId: number; children: ReactNode }) {
  const { filters, applied } = useContext(DrillContext);
  const [, setParams] = useSearchParams();
  return (
    <DrillProvider dashboardId={dashboardId} filters={filters} applied={applied} onChange={(values) => setParams((now) => writeFilterValues(filters, values, now))}>
      <div className="px-6 empty:hidden max-phone:px-3.5">
        <DrillNote />
      </div>
      {children}
    </DrillProvider>
  );
}

/** The common actions by name; the rare ones behind "…". */
function Actions({ tools, onClose }: { tools: CardTool[]; onClose: () => void }) {
  const rare = tools.filter((tool) => tool.id === 'save' || tool.id === 'alert' || tool.id === 'locked');
  return (
    <div role="group" aria-label={t('widget.actions')} className="flex flex-wrap items-center gap-0.5 max-phone:grid max-phone:w-full max-phone:auto-cols-[minmax(min-content,1fr)] max-phone:grid-flow-col max-phone:items-stretch">
      {tools.map((tool) => {
        if (tool.id === 'edit' || tool.id === 'question') {
          return (
            <Link key={tool.id} to={tool.to} className={NAMED_ACTION}>
              <Icon name={tool.icon} className={tool.id === 'question' ? 'rtl:-scale-x-100' : ''} />
              {tool.label}
            </Link>
          );
        }
        if (tool.id === 'refresh') {
          return (
            <button key={tool.id} type="button" disabled={tool.disabled} onClick={tool.onSelect} className={NAMED_ACTION}>
              <Icon name={tool.icon} className={tool.spinning ? 'animate-spin' : ''} />
              {tool.label}
            </button>
          );
        }
        if (tool.id === 'download') {
          return <DownloadMenu key={tool.id} page tool={tool} className={NAMED_ACTION} />;
        }
        return null;
      })}
      {rare.length > 0 && (
        <div className="grid place-items-center">
          <CardMenu tools={rare} />
        </div>
      )}
      <button type="button" onClick={onClose} className={NAMED_ACTION}>
        <Icon name="close" />
        {t('action.close')}
      </button>
    </div>
  );
}

/** The answer itself, on the stage. A number stands on the brand's colour, in the middle when nothing is drawn under it. */
function Stage({ widget, layout, run, actions, info, view }: Pick<EnlargedCardProps, 'widget' | 'layout' | 'run' | 'actions' | 'info'> & { view: View }) {
  const answered = run.isSuccess && run.data.rows.length > 0;
  const table = view === 'table' && answered;
  const figure = widget.chart_type === 'kpi' && answered && !table;
  return (
    <div
      data-shape={layout}
      data-figure={figure ? '' : undefined}
      className={`answer-stage flex min-h-0 flex-1 flex-col overflow-hidden ${figure ? '' : 'bg-panel'} ${layout === 'spaced' ? 'mx-6 mb-6 max-phone:mx-3 max-phone:mb-3' : 'border-t border-seam'}`}
    >
      {/* The container is the room inside the padding, which is what a figure has to fit. */}
      <div className={`@container flex min-h-0 flex-1 flex-col overflow-auto ${table || widget.chart_type === 'table' ? '' : 'px-(--cell-x) pt-5 pb-(--cell-b)'}`}>
        <CardContext value={info}>
          {/* The same drawing as on the board, given the room of the widest and tallest card. */}
          <div className={figure && isLoneFigure(widget) ? 'my-auto flex flex-col items-center [&_p]:justify-center [&>div]:items-center [&>div>span]:self-center' : 'flex min-h-0 flex-1 flex-col'}>
            {table ? (
              <MarkTable result={run.data} columns={widget.visual_config.table_columns} money={widget.visual_config.money} category={widget.visual_config.x} />
            ) : (
              <CardBody widget={{ ...widget, width: 24, height: 3 }} run={run} actions={actions} />
            )}
          </div>
        </CardContext>
      </div>
    </div>
  );
}

/** A layout effect, so the dialog is closed while it is still on the page. */
function useModal(dialog: RefObject<HTMLDialogElement | null>) {
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [dialog]);
}

/**
 * Closing, with the focus given back to what opened the card. Kept here and not left to the browser: the app covers
 * the page while the window is away, which closes the dialog and opens it again with nothing to go back to.
 */
function useLeave(dialog: RefObject<HTMLDialogElement | null>, onClose: () => void) {
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    // Declared before the dialog opens, so this still sees the button that was pressed.
    opener.current ??= document.activeElement;
  }, []);
  return () => {
    dialog.current?.close();
    if (opener.current instanceof HTMLElement) opener.current.focus();
    onClose();
  };
}

/**
 * One card over the whole window (DESIGN.md, Enlarged card): its title, the applied filters in words and its
 * actions, around the result the board already holds. It sends no query of its own.
 */
export default function EnlargedCard({ widget, layout, run, actions, info, tools, period, receipt, onClose }: EnlargedCardProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [view, setView] = useState<View>('chart');
  const { filters, applied } = useContext(DrillContext);

  const leave = useLeave(dialog, onClose);
  useModal(dialog);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      data-enlarged=""
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none flex-col overflow-hidden bg-bg p-0 text-ink open:flex"
    >
      <header className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 px-6 pt-4.5 pb-3 max-phone:px-3.5 max-phone:pt-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 id={titleId} className="text-board-title font-bold text-balance wrap-anywhere max-phone:text-headline">
              {widget.title}
            </h2>
            {period !== null && <span className="text-title text-muted">{period}</span>}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-label text-muted">
            <span>{filtersSummary(filters, applied)}</span>
            <Freshness run={run} />
          </p>
        </div>
        <div className="flex flex-wrap items-end justify-end gap-x-4 gap-y-2 max-phone:w-full">
          {widget.chart_type !== 'table' && !isLoneFigure(widget) && (
            <div className="min-w-48 max-phone:w-full [&>div>span]:sr-only">
              <Segmented<View>
                label={t('board.view')}
                value={view}
                options={[
                  { id: 'chart', label: t('question.tab_chart') },
                  { id: 'table', label: t('board.table') },
                ]}
                onChange={setView}
              />
            </div>
          )}
          <Actions tools={tools} onClose={leave} />
        </div>
      </header>
      <div className="px-6 empty:hidden max-phone:px-3.5">{receipt}</div>
      <StageDrill dashboardId={widget.dashboard_id}>
        <Stage widget={widget} layout={layout} run={run} actions={actions} info={info} view={view} />
      </StageDrill>
    </dialog>
  );
}
