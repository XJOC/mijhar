/* The whole board small: every card's title in its place, and every free cell. */
import type { CSSProperties, PointerEvent } from 'react';

import type { Widget } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { joinList } from '../../../i18n/list';
import { cardListTitle } from '../../editor/cardLabels';
import { freeCells, lastRow, readingOrder, type Box, type Cell } from './placement';
import type { Session } from './session';
import { describeCard, placeWords } from './words';

export interface MapActions {
  pressBlock: (id: number, event: PointerEvent<HTMLButtonElement>) => void;
  chooseBlock: (id: number) => void;
  chooseCell: (cell: Cell) => void;
}

// A row holds the two title lines of a card one row tall.
const GRID = 'grid grid-cols-4 auto-rows-[48px] gap-0.75';
const BLOCK = 'flex min-w-0 cursor-grab touch-none select-none items-start overflow-hidden rounded-sm border px-1.5 py-0.75 text-start text-label-small leading-[1.35] transition-colors duration-150 ease-standard';

function blockClass(selected: boolean, landing: boolean): string {
  if (landing) {
    return `${BLOCK} border-dashed border-accent bg-accent/10 text-transparent`;
  }
  return selected
    ? `${BLOCK} border-accent bg-accent-wash text-ink inset-ring inset-ring-accent`
    : `${BLOCK} border-seam-strong bg-panel-2 text-ink-2 hover:border-muted hover:text-ink`;
}

function placeOf(box: Box): CSSProperties {
  return { gridColumn: `${String(box.col)} / span ${String(box.width)}`, gridRow: `${String(box.row)} / span ${String(box.height)}` };
}

function Block({ widget, box, session, actions }: { widget: Widget; box: Box; session: Session; actions: MapActions }) {
  const title = cardListTitle(widget);
  const selected = session.selected === box.id;
  return (
    <button
      type="button"
      data-block={box.id}
      aria-pressed={selected}
      aria-label={describeCard(title, widget, box)}
      onPointerDown={(event) => actions.pressBlock(box.id, event)}
      onClick={() => actions.chooseBlock(box.id)}
      style={placeOf(box)}
      className={blockClass(selected, session.held?.how === 'drag' && session.held.id === box.id)}
    >
      {/* The real title wraps between words, two lines for each row the card covers. */}
      <span className="line-clamp-(--lines) [overflow-wrap:normal] [word-break:keep-all]" style={{ '--lines': box.height * 2 } as CSSProperties}>
        {title}
      </span>
    </button>
  );
}

/** "4 أعمدة وصفان": the board's size above the map. */
function MapHead({ rows }: { rows: number }) {
  // An empty board still draws one row of free cells.
  const drawn = Math.max(rows, 1);
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-title font-semibold">{t('arrange.map')}</h2>
      <span className="text-label text-muted">{joinList([t('arrange.four_columns'), plural('table.rows', drawn, String(drawn))])}</span>
    </div>
  );
}

export function BoardMap({ widgets, session, actions }: { widgets: readonly Widget[]; session: Session; actions: MapActions }) {
  const byId = new Map(widgets.map((widget) => [widget.id, widget]));
  const rows = lastRow(session.boxes);
  const ruler = 'font-mono text-mono-small text-muted';
  return (
    <>
      <MapHead rows={rows} />
      <div className="max-phone:max-h-[38vh] max-phone:overflow-auto">
        <div className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-1 max-phone:grid-cols-[minmax(0,1fr)]">
          <div aria-hidden="true" className={`col-start-2 grid h-4.5 grid-cols-4 items-end gap-x-0.75 max-phone:col-start-1 ${ruler}`}>
            {[1, 2, 3, 4].map((col) => (
              <span key={col} className="text-center">
                {col}
              </span>
            ))}
          </div>
          <div aria-hidden="true" className={`col-start-1 grid auto-rows-[48px] gap-y-0.75 max-phone:hidden ${ruler}`}>
            {Array.from({ length: rows + 1 }, (_, index) => (
              <span key={index} className="grid place-items-center">
                {index + 1}
              </span>
            ))}
          </div>
          <div data-map="" aria-label={t('arrange.map')} role="group" className={`col-start-2 max-phone:col-start-1 ${GRID}`}>
            {freeCells(session.boxes, 1).map((cell) => (
              <button
                key={`${String(cell.col)}-${String(cell.row)}`}
                type="button"
                data-free=""
                aria-label={t('arrange.slot').replace('{place}', placeWords(cell))}
                onClick={() => actions.chooseCell(cell)}
                style={{ gridColumn: cell.col, gridRow: cell.row }}
                className={`rounded-sm border border-dashed border-prev ${session.selected === null ? '' : 'hover:border-accent hover:bg-accent/8'}`}
              />
            ))}
            {readingOrder(session.boxes).map((box) => {
              const widget = byId.get(box.id);
              return widget === undefined ? null : <Block key={box.id} widget={widget} box={box} session={session} actions={actions} />;
            })}
          </div>
        </div>
      </div>
    </>
  );
}
