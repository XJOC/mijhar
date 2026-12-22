import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import type { DashboardView, Layout, Widget } from '../../api/types';
import { t } from '../../i18n';
import { joinList, sizeWords } from '../../i18n/list';
import { isKpiLike } from '../dashboards/cardKind';
import { boardClass, columnSpan, isArranged, orderWidgets, rowSpanClass, spanClass } from '../dashboards/grid';
import { resolveOpenTab, TAB_PARAM, tabWidgets } from '../dashboards/tabs';
import { COLUMNS, THIRD } from '../dashboards/units';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { cellFrame } from '../dashboards/WidgetCard';
import { arrangedRow, editedRow, type RowCell } from './boardRow';
import { BOARD_ROW, useRowUnit } from './useRowUnit';
import type { WidgetForm } from './widgetInput';

/** A card that shares the row, drawn as a dim cell with its title only. */
interface GhostCellProps {
  cell: Widget;
  width: number;
  layout: Layout;
  /** The edited card's height: the ghost shows the row, not the neighbour's own height. */
  height: number;
}

function GhostCell({ cell, width, layout, height }: GhostCellProps) {
  return (
    <div
      aria-hidden="true"
      className={`flex min-w-0 flex-col overflow-hidden bg-bg px-3.5 pt-3 pb-3.5 max-phone:hidden ${cellFrame(layout)} ${spanClass(width, cell.chart_type)} ${rowSpanClass(height)}`}
    >
      <span className="truncate text-title-card font-medium text-muted">{cell.title}</span>
      <span className="mt-3.5 block h-2.5 w-7/10 rounded-sm bg-skel opacity-70" />
      <span className="mt-3.5 block h-2.5 w-9/20 rounded-sm bg-skel opacity-70" />
    </div>
  );
}

/** "On the board: three quarters and 2 rows, beside ..." and, on phones, how the card sits there. */
function WhereLine({ form, neighbours, needsDashboard }: { form: WidgetForm; neighbours: readonly Widget[]; needsDashboard: boolean }) {
  if (needsDashboard) {
    // A card from the explorer has no dashboard yet, so there are no neighbours to name.
    return <span>{t('builder.size_pick_dashboard').replace('{size}', sizeWords(form.width, form.height))}</span>;
  }
  let beside: ReactNode = t('editor.alone');
  if (form.width >= COLUMNS) {
    beside = t('editor.full_width');
  } else if (neighbours.length > 0) {
    beside = (
      <>
        {t('editor.beside')} <b className="font-medium text-ink-2">{joinList(neighbours.map((widget) => widget.title))}</b>
      </>
    );
  }
  const phoneHalf = isKpiLike(form.chart_type) && form.width <= THIRD;
  return (
    <span>
      {t('editor.where')} {sizeWords(form.width, form.height)}
      {t('list.comma')}{' '}
      <span className="max-phone:hidden">{beside}</span>
      <span className="hidden max-phone:inline">{phoneHalf ? t('editor.phone_half') : t('editor.phone_full')}</span>
    </span>
  );
}

interface PreviewBoardProps {
  dashboard: DashboardView;
  /** null for a new card, which goes after the last one. */
  widgetId: number | null;
  form: WidgetForm;
  card: ReactNode;
  /** The card is on no dashboard yet. */
  needsDashboard?: boolean;
}

/** The edited card's row: as the flow puts it, or as saved when the card's tab is arranged. */
function useEditedRow(dashboard: DashboardView, widgetId: number | null, width: number): RowCell[] {
  const [params] = useSearchParams();
  const own = dashboard.widgets.find((widget) => widget.id === widgetId);
  // A new card goes into the tab the editor was opened from.
  const tabId = own === undefined ? resolveOpenTab(dashboard.tabs, params.get(TAB_PARAM)).tab?.id : own.tab_id;
  const tabCards = tabWidgets(orderWidgets(dashboard.widgets), typeof tabId === 'number' ? { id: tabId } : null);
  return isArranged(tabCards) ? arrangedRow(tabCards, widgetId, width) : editedRow(tabCards, widgetId, width);
}

/** The card inside a ghost of its dashboard row, at the board's proportions. */
export function PreviewBoard({ dashboard, widgetId, form, card, needsDashboard = false }: PreviewBoardProps) {
  const { board, unit } = useRowUnit();
  const layout = useBoardLayout();
  const row = useEditedRow(dashboard, widgetId, form.width);
  const neighbours = row.flatMap((cell) => (cell.widget === null ? [] : [cell.widget]));
  // A figure does not shrink with the columns: under the board's own row its last lines are sliced off.
  const style = { '--board-row': `${String(isKpiLike(form.chart_type) ? BOARD_ROW : unit)}px` } as CSSProperties;
  return (
    <>
      <div className="flex min-h-control items-center text-label text-muted">
        <WhereLine form={form} neighbours={neighbours} needsDashboard={needsDashboard} />
      </div>
      {/* On a phone a row grows to its content, as the board's own does there. */}
      <div ref={board} style={style} className={boardClass(layout, { fit: true })}>
        {row.map((cell, index) => {
          if (cell.gap === true) {
            return <div key={`gap-${String(index)}`} aria-hidden="true" className={`max-phone:hidden ${columnSpan(cell.width)}`} />;
          }
          return cell.widget === null ? (
            <Fragment key="edited">{card}</Fragment>
          ) : (
            <GhostCell key={cell.widget.id} cell={cell.widget} width={cell.width} layout={layout} height={form.height} />
          );
        })}
      </div>
    </>
  );
}
