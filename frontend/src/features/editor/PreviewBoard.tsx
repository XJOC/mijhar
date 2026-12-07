import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import type { DashboardView, Widget } from '../../api/types';
import { plural, t } from '../../i18n';
import { boardClass, rowSpanClass, spanClass } from '../dashboards/grid';
import { cellFrame } from '../dashboards/WidgetCard';
import { editedRow } from './boardRow';
import type { WidgetForm } from './widgetInput';

// DESIGN.md, Card editor: the row unit scales with the column, 174px at a
// 287px column, and never grows past the board's own 174px.
const BOARD_ROW = 174;
const BOARD_COLUMN = 287;
const PHONE = '(max-width: 760px)';

/**
 * The board's row unit at this width. On phones the preview is as wide as
 * the phone's own board, so it keeps the board's unit.
 */
function useRowUnit() {
  const board = useRef<HTMLDivElement>(null);
  const [unit, setUnit] = useState(BOARD_ROW);
  useEffect(() => {
    const element = board.current;
    if (element === null) {
      return undefined;
    }
    const observer = new ResizeObserver(([entry]) => {
      const column = ((entry?.contentRect.width ?? 0) - 3) / 4;
      const phone = window.matchMedia(PHONE).matches;
      setUnit(phone ? BOARD_ROW : Math.round(BOARD_ROW * Math.min(1, column / BOARD_COLUMN)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { board, unit };
}

/** A card that shares the row, drawn as a dim cell with its title only. */
interface GhostCellProps {
  cell: Widget;
  width: number;
  layout: DashboardView['layout'];
  /** The edited card's height: the ghost shows the row, not the neighbour's own height. */
  height: number;
}

function GhostCell({ cell, width, layout, height }: GhostCellProps) {
  return (
    <div
      aria-hidden="true"
      className={`flex min-w-0 flex-col overflow-hidden bg-bg px-3.5 pt-3 pb-3.5 max-phone:hidden ${cellFrame(layout, false)} ${spanClass(width, cell.chart_type)} ${rowSpanClass(height)}`}
    >
      <span className="truncate text-title-card font-medium text-muted">{cell.title}</span>
      <span className="mt-3.5 block h-2.5 w-7/10 rounded-sm bg-skel opacity-70" />
      <span className="mt-3.5 block h-2.5 w-9/20 rounded-sm bg-skel opacity-70" />
    </div>
  );
}

/** "في اللوحة: 3 من 4 أعمدة وصفان، بجانب ..." and, on phones, how the card sits there. */
function WhereLine({ form, neighbours }: { form: WidgetForm; neighbours: readonly Widget[] }) {
  let beside: ReactNode = t('editor.alone');
  if (form.width >= 4) {
    beside = t('editor.full_width');
  } else if (neighbours.length > 0) {
    beside = (
      <>
        {t('editor.beside')} <b className="font-medium text-ink-2">{neighbours.map((widget) => widget.title).join(' و')}</b>
      </>
    );
  }
  const phoneHalf = form.chart_type === 'kpi' && form.width === 1;
  return (
    <span>
      {t('editor.where')} {t('editor.width_of').replace('{count}', String(form.width))} و
      {plural('table.rows', form.height, String(form.height))}،{' '}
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
  /** Beside the size line on phones, where the run bar is folded away. */
  runButton: ReactNode;
}

/** The card inside a ghost of its dashboard row, at the board's proportions. */
export function PreviewBoard({ dashboard, widgetId, form, card, runButton }: PreviewBoardProps) {
  const { board, unit } = useRowUnit();
  const row = editedRow(dashboard.widgets, widgetId, form.width);
  const neighbours = row.flatMap((cell) => (cell.widget === null ? [] : [cell.widget]));
  const style = { '--board-row': `${String(unit)}px` } as CSSProperties;
  return (
    <>
      <div className="flex min-h-8 items-center justify-between gap-3 text-label text-muted">
        <WhereLine form={form} neighbours={neighbours} />
        {runButton}
      </div>
      <div ref={board} style={style} className={boardClass(dashboard.layout)}>
        {row.map((cell) =>
          cell.widget === null ? (
            <Fragment key="edited">{card}</Fragment>
          ) : (
            <GhostCell key={cell.widget.id} cell={cell.widget} width={cell.width} layout={dashboard.layout} height={form.height} />
          ),
        )}
      </div>
    </>
  );
}
