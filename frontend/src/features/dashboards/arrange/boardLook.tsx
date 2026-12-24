/* The board as arrange mode draws it: one grid for every card of the tab, its free cells, and its frames. */
import type { KeyboardEvent, PointerEvent } from 'react';

import type { Layout, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { cardListTitle } from '../../editor/cardLabels';
import { leadCard } from '../cardKind';
import { CardOverlay, type CardState } from './CardOverlay';
import { COLUMNS, freeSlots, lastRow, readingOrder, type Box, type Cell } from './placement';
import type { Session } from './session';
import type { BoardLook, CardLook } from './store';
import { describeCard, placeWords } from './words';

export interface BoardActions {
  pressCard: (id: number, event: PointerEvent<HTMLDivElement>) => void;
  pressCorner: (id: number, event: PointerEvent<HTMLSpanElement>) => void;
  keyDown: (id: number, event: KeyboardEvent<HTMLDivElement>) => void;
  chooseCell: (cell: Cell) => void;
}

export interface LookInput {
  session: Session;
  widgets: readonly Widget[];
  plan: boolean;
  layout: Layout;
  actions: BoardActions;
  settled: (grid: HTMLElement) => void;
}

export const KEYS_ID = 'arrange-keys';

const FRAME =
  'relative flex min-h-0 min-w-0 cursor-grab touch-none select-none flex-col -outline-offset-3 [&>div>section]:flex-1 [&_header]:ps-5 [&_[data-card-tools]]:hidden hover:[&>div>section]:bg-cell-hover';

function stateOf(session: Session, id: number): CardState {
  if (session.held?.id === id) {
    return session.held.how === 'keys' ? 'picked' : session.held.how === 'drag' ? 'landing' : 'selected';
  }
  return session.selected === id ? 'selected' : 'idle';
}

function frameClass(widget: Widget, state: CardState, plan: boolean): string {
  const text = widget.chart_type === 'text' ? ' [&>div>section]:ps-8' : '';
  const hidden = plan ? ' [&>div>section]:invisible' : '';
  const faded = state === 'landing' ? ' [&>div>section]:opacity-18 [&>div>div]:opacity-18' : '';
  return `${FRAME}${text}${hidden}${faded}`;
}

function cardLook(input: LookInput, widget: Widget, box: Box, rank: number, lead: boolean): CardLook {
  const { session, plan, layout, actions } = input;
  const state = stateOf(session, box.id);
  const title = cardListTitle(widget);
  return {
    width: box.width,
    height: box.height,
    rank,
    frame: {
      'data-arrange': box.id,
      role: 'group',
      tabIndex: 0,
      'aria-roledescription': t('arrange.card_role'),
      'aria-label': describeCard(title, widget, box),
      'aria-describedby': KEYS_ID,
      className: frameClass(widget, state, plan),
      style: { gridColumn: `${String(box.col)} / span ${String(box.width)}`, gridRow: `${String(box.row)} / span ${String(box.height)}` },
      onPointerDown: (event) => actions.pressCard(box.id, event),
      onKeyDown: (event) => actions.keyDown(box.id, event),
    },
    overlay: (
      <CardOverlay
        widget={widget}
        title={title}
        box={box}
        state={state}
        resizing={session.held?.how === 'resize' && session.held.id === box.id}
        spaced={layout === 'spaced'}
        plan={plan}
        lead={lead}
        onCorner={(event) => actions.pressCorner(box.id, event)}
      />
    ),
  };
}

// A free cell is a click and tap target, so its outline is `prev`, the quiet grey that keeps 3:1.
const SLOT =
  'relative cursor-pointer bg-[color-mix(in_oklab,var(--color-panel)_40%,var(--color-bg))] after:absolute after:border after:border-dashed after:border-prev after:transition-colors after:duration-150 after:ease-standard';

/** Every free cell, and one empty row under the last card, so a card can be dropped at the end. */
function Slots({ boxes, spaced, selected, onChoose }: { boxes: readonly Box[]; spaced: boolean; selected: boolean; onChoose: (cell: Cell) => void }) {
  const shape = spaced ? 'rounded-sheet after:inset-0 after:rounded-sheet' : 'after:inset-1.5 after:rounded-sm';
  const aim = selected ? 'hover:after:border-accent hover:after:bg-accent/8' : '';
  return freeSlots(boxes).map((cell) => (
    <button
      key={`${String(cell.col)}-${String(cell.row)}`}
      type="button"
      // The keyboard carries a card with the arrows, so the cells are not tab stops.
      tabIndex={-1}
      aria-label={t('arrange.slot').replace('{place}', placeWords(cell))}
      onClick={() => onChoose(cell)}
      style={{ gridColumn: `${String(cell.col)} / span ${String(cell.width)}`, gridRow: cell.row }}
      className={`${SLOT} ${shape} ${aim}`}
    />
  ));
}

/** The blueprint view's column numbers above the board and row numbers at its inline start. */
function Rulers({ rows, spaced }: { rows: number; spaced: boolean }) {
  const text = 'font-figure text-figure-small text-muted';
  return (
    <>
      <div aria-hidden="true" className={`col-start-2 row-start-1 grid grid-cols-24 items-end border-b border-seam pb-0.5 ${text} ${spaced ? 'gap-x-4' : 'gap-x-px'}`}>
        {Array.from({ length: COLUMNS }, (_, i) => i + 1).map((col) => (
          <span key={col} className="text-center">
            {col}
          </span>
        ))}
      </div>
      <div aria-hidden="true" className={`col-start-1 row-start-2 grid auto-rows-(--board-row) border-e border-seam ${text} ${spaced ? 'gap-y-4' : 'gap-y-px'}`}>
        {Array.from({ length: rows }, (_, index) => (
          <span key={index} className="grid place-items-center">
            {index + 1}
          </span>
        ))}
      </div>
    </>
  );
}

function gridClass(layout: Layout, plan: boolean): string {
  // Joined cells run to the page's edges, as they do outside this mode, unless the rulers stand there.
  const joined = `gap-px overflow-hidden border-y border-seam bg-panel ${plan ? '' : '-mx-(--page-x,0px)'}`;
  const shape = layout === 'spaced' ? 'gap-4' : joined;
  return `relative grid grid-cols-24 auto-rows-(--board-row) max-phone:hidden ${shape} ${plan ? 'col-start-2 row-start-2' : ''}`;
}

export function buildLook(input: LookInput): BoardLook {
  const { session, widgets, plan, layout, actions, settled } = input;
  const byId = new Map(widgets.map((widget) => [widget.id, widget]));
  const ranks = new Map(readingOrder(session.boxes).map((box, index) => [box.id, index]));
  const lead = leadCard(widgets);
  const looks = new Map(
    session.boxes.flatMap((box) => {
      const widget = byId.get(box.id);
      return widget === undefined ? [] : [[box.id, cardLook(input, widget, box, ranks.get(box.id) ?? 0, box.id === lead)] as const];
    }),
  );
  const spaced = layout === 'spaced';
  return {
    stage: plan ? 'grid grid-cols-[26px_minmax(0,1fr)] grid-rows-[22px_auto] gap-x-1.5 max-phone:hidden' : 'contents',
    before: plan ? <Rulers rows={lastRow(session.boxes) + 1} spaced={spaced} /> : null,
    grid: gridClass(layout, plan),
    after: <Slots boxes={session.boxes} spaced={spaced} selected={session.selected !== null} onChoose={actions.chooseCell} />,
    card: (id) => looks.get(id) ?? null,
    settled,
  };
}
