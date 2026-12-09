import { Fragment, type CSSProperties, type ReactNode } from 'react';

import type { DashboardView, Layout, Widget } from '../../api/types';
import { t } from '../../i18n';
import { joinList, sizeWords } from '../../i18n/list';
import { boardClass, rowSpanClass, spanClass } from '../dashboards/grid';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { cellFrame } from '../dashboards/WidgetCard';
import { editedRow } from './boardRow';
import { useRowUnit } from './useRowUnit';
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

/** "On the board: 3 of 4 columns and 2 rows, beside ..." and, on phones, how the card sits there. */
function WhereLine({ form, neighbours, needsDashboard }: { form: WidgetForm; neighbours: readonly Widget[]; needsDashboard: boolean }) {
  if (needsDashboard) {
    // A card from the explorer has no dashboard yet, so there are no neighbours to name.
    return <span>{t('builder.size_pick_dashboard').replace('{size}', sizeWords(form.width, form.height))}</span>;
  }
  let beside: ReactNode = t('editor.alone');
  if (form.width >= 4) {
    beside = t('editor.full_width');
  } else if (neighbours.length > 0) {
    beside = (
      <>
        {t('editor.beside')} <b className="font-medium text-ink-2">{joinList(neighbours.map((widget) => widget.title))}</b>
      </>
    );
  }
  const phoneHalf = form.chart_type === 'kpi' && form.width === 1;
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
  /** Beside the size line on phones, where the run bar is folded away. */
  runButton: ReactNode;
  /** The card is on no dashboard yet. */
  needsDashboard?: boolean;
}

/** The card inside a ghost of its dashboard row, at the board's proportions. */
export function PreviewBoard({ dashboard, widgetId, form, card, runButton, needsDashboard = false }: PreviewBoardProps) {
  const { board, unit } = useRowUnit();
  const layout = useBoardLayout();
  const row = editedRow(dashboard.widgets, widgetId, form.width);
  const neighbours = row.flatMap((cell) => (cell.widget === null ? [] : [cell.widget]));
  const style = { '--board-row': `${String(unit)}px` } as CSSProperties;
  return (
    <>
      <div className="flex min-h-8 items-center justify-between gap-3 text-label text-muted">
        <WhereLine form={form} neighbours={neighbours} needsDashboard={needsDashboard} />
        {runButton}
      </div>
      <div ref={board} style={style} className={boardClass(layout)}>
        {row.map((cell) =>
          cell.widget === null ? (
            <Fragment key="edited">{card}</Fragment>
          ) : (
            <GhostCell key={cell.widget.id} cell={cell.widget} width={cell.width} layout={layout} height={form.height} />
          ),
        )}
      </div>
    </>
  );
}
