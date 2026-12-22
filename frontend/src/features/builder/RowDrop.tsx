import { useEffect, useState, type DragEvent, type ReactNode } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { Schema } from '../../api/types';
import { Icon, type IconName } from '../../components/icons';
import { t, type MessageKey } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { BuilderIcon, type BuilderIconName } from './builderIcons';
import { applyColumnAction, dropAction, zonesOf, type ColumnAction, type ShelfColumn, type Zone } from './columnActions';
import { draggedColumn } from './columnDrag';
import { columnInfo } from './columnInfo';
import { columnLabel } from './labels';
import { fnWord } from './MeasurePanels';
import type { OpenPanel } from './panelState';
import { isTableColumnRef, sameRef } from './refs';
import { Sentence } from './ui';

export const ROW_TITLE: Record<Zone, MessageKey> = {
  measure: 'desk.row_measure',
  breakdown: 'desk.row_breakdown',
  condition: 'desk.row_condition',
  sort: 'desk.row_sort',
};

const ROW_ICON: Record<Exclude<Zone, 'breakdown'>, BuilderIconName> = { measure: 'sum', condition: 'funnel', sort: 'sort' };
const BREAKDOWN_ICON: IconName = 'grid';

/** The column being dragged anywhere on the page, so every row can answer before the pointer reaches it. */
export function useDraggedColumn(): ShelfColumn | null {
  const [column, setColumn] = useState<ShelfColumn | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = (event: globalThis.DragEvent) => {
      // Read now, shown a moment later: a browser drops a drag whose page changes inside its own dragstart.
      const found = draggedColumn(event as unknown as DragEvent);
      timer = setTimeout(() => setColumn(found), 0);
    };
    const stop = () => {
      clearTimeout(timer);
      setColumn(null);
    };
    document.addEventListener('dragstart', start);
    document.addEventListener('dragend', stop);
    document.addEventListener('drop', stop);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('dragstart', start);
      document.removeEventListener('dragend', stop);
      document.removeEventListener('drop', stop);
    };
  }, []);
  return column;
}

export type RowAnswer = { action: ColumnAction } | { refuse: MessageKey };

/** What a row says to a column over it: what dropping will do, or why it will not. */
export function rowAnswer(def: BuilderDef, schema: Schema, column: ShelfColumn, zone: Zone): RowAnswer {
  const joined = column.join === null ? def : { ...def, joins: [...def.joins, column.join] };
  if (columnInfo(joined, schema, column.ref) === null) {
    return { refuse: 'desk.drop_gone' };
  }
  const action = dropAction(def, schema, column, zone);
  if (action === null) {
    if (zone === 'measure') return { refuse: 'desk.drop_no_measure' };
    return { refuse: zone === 'sort' ? 'desk.drop_sort_summary' : 'desk.drop_no_break' };
  }
  const used =
    action.zone === 'measure'
      ? def.measures.some((m) => m.fn !== 'count' && m.fn === action.fn && sameRef(m.column, column.ref))
      : action.zone !== 'condition' && zonesOf(def, column.ref).includes(zone);
  return used ? { refuse: 'desk.drop_used' } : { action };
}

/** The line over a row while a column moves. It lies on the row, so nothing shifts under the pointer. */
function DropLine({ column, answer, zone }: { column: ShelfColumn; answer: RowAnswer; zone: Zone }) {
  const { labels } = useBuilderEnv();
  const ref = column.ref;
  const name = isTableColumnRef(ref) ? (columnLabel(labels, ref.table, ref.name) ?? ref.name) : ref.computed;
  const look = 'action' in answer ? 'border-accent text-ink' : 'border-seam-strong text-muted';
  return (
    <p role="status" className={`pointer-events-none absolute inset-1 z-10 flex items-center justify-center rounded-sm border border-dashed bg-panel/95 px-3 text-center text-control ${look}`}>
      {'action' in answer ? (
        <span>
          <Sentence text={t('desk.drop')} slots={{ action: <b className="font-semibold">{answer.action.zone === 'measure' ? fnWord(answer.action.fn) : t(ROW_TITLE[zone])}</b> }} /> <bdi>{name}</bdi>
        </span>
      ) : (
        t(answer.refuse)
      )}
    </p>
  );
}

interface RowDropProps {
  zone: Zone;
  /** The column on the move, or null. */
  moving: ShelfColumn | null;
  onOpen: OpenPanel;
  children: ReactNode;
}

/** One of the four rows: its name, its pills, and what it does with a dragged column. */
export function RowDrop({ zone, moving, onOpen, children }: RowDropProps) {
  const { def, schema, onDef } = useBuilderEnv();
  const answer = moving === null ? null : rowAnswer(def, schema, moving, zone);
  const over = (event: DragEvent) => {
    const column = draggedColumn(event);
    if (column !== null && 'action' in rowAnswer(def, schema, column, zone)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  };
  const drop = (event: DragEvent<HTMLElement>) => {
    const column = draggedColumn(event);
    if (column === null) return;
    const found = rowAnswer(def, schema, column, zone);
    if (!('action' in found)) return;
    event.preventDefault();
    const result = applyColumnAction(def, schema, column, found.action);
    if ('def' in result) onDef?.(result.def);
    else onOpen(result.open, event.currentTarget);
  };
  return (
    <section aria-label={t(ROW_TITLE[zone])} data-zone={zone} onDragOver={over} onDrop={drop}
      className="relative flex min-w-0 items-start gap-2 bg-panel px-3 py-2 max-phone:min-h-13 max-phone:items-center max-phone:px-3.5 max-phone:py-1">
      <h2 className="flex min-h-9 w-26 shrink-0 items-center whitespace-nowrap gap-2 text-control font-semibold text-ink max-phone:min-h-0">
        {zone === 'breakdown' ? <Icon name={BREAKDOWN_ICON} size={16} className="text-muted" /> : <BuilderIcon name={ROW_ICON[zone]} size={16} className="text-muted" />}
        {t(ROW_TITLE[zone])}
      </h2>
      {/* On a phone the pills are one strip that scrolls sideways; the page never does. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 max-phone:flex-nowrap max-phone:overflow-x-auto max-phone:py-0.5 max-phone:[&>*]:shrink-0 max-phone:[&>*]:whitespace-nowrap">{children}</div>
      {moving !== null && answer !== null && <DropLine column={moving} answer={answer} zone={zone} />}
    </section>
  );
}
