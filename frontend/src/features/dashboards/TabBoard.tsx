import { memo, useMemo, type ReactNode } from 'react';

import type { FilterValues, Layout, Widget } from '../../api/types';
import { t } from '../../i18n';
import { questionPath } from '../questions/path';
import { isPrivateCard } from './AnalyticCard';
import { CardFrame } from './arrange/BoardHost';
import type { Cell } from './arrange/placement';
import { useLook, type LookStore } from './arrange/store';
import { cardOf, leadCard } from './cardKind';
import { cardEditorPath } from './cardTools';
import { aloneOnPhone, boardClass, boardPlaces, growsOnPhone } from './grid';
import { linkedPair } from './linkedFilters';
import { boardSegments } from './tabs';
import { HeadingCard, TextCard } from './TextCards';
import { useDashboard } from './useDashboard';
import { WidgetCard } from './WidgetCard';

interface TabBoardProps {
  /** The cards of the open tab, or of the whole dashboard when it has no tabs. */
  widgets: readonly Widget[];
  layout: Layout;
  filters: FilterValues;
  /** Set when filters are applied; empty results then suggest clearing them. */
  onClearFilters: (() => void) | undefined;
  /** The user is an admin, to whom alone a card's database is named. */
  admin: boolean;
  /** The user builds here and nothing locks the whole dashboard, so its cards open in the editor. */
  editable: boolean;
  /** Whether this person may keep a card's own query as a saved question. */
  savable: (widget: Widget) => boolean;
  /** The project a card reads, for admins; null where it is the dashboard's own. */
  databaseName: (databaseId: number | null) => string | null;
  /** What arrange mode says about each card while it is open. */
  store: LookStore;
}

interface BoardCardProps {
  widget: Widget;
  /** The size on show, which arrange mode may have changed before it is saved. */
  width: number;
  height: number;
  layout: Layout;
  filters: FilterValues;
  onClearFilters: (() => void) | undefined;
  editTo: string | undefined;
  /** Why this card in particular stays closed. */
  locked: string | undefined;
  /** The page of the saved question the card shows. */
  questionTo: string | undefined;
  savable: boolean;
  alertsAllowed: boolean;
  databaseName: string | null;
  place: Cell | undefined;
  lead: boolean;
  /** Nothing stands beside it on a phone, so it takes the row. */
  alone: boolean;
}

/** One card. Memoized, so a card moved in arrange mode is not drawn again: only its frame is. */
const BoardCard = memo(function BoardCard(props: BoardCardProps) {
  const { widget, width, height, layout, filters, onClearFilters, editTo, locked, questionTo, savable, databaseName, place, lead, alone } = props;
  const sized = useMemo(
    () => (widget.width === width && widget.height === height ? widget : { ...widget, width, height }),
    [widget, width, height],
  );
  const card = cardOf(sized);
  return card.kind === 'text' ? (
    <TextCard widget={card.widget} layout={layout} editTo={editTo} place={place} />
  ) : (
    <WidgetCard widget={card.widget} layout={layout} filters={filters} actions={{ onClearFilters, editTo, locked, questionTo, savable }} alertsAllowed={props.alertsAllowed} databaseName={databaseName} place={place} lead={lead} alone={alone} />
  );
});

/** A heading between two boards; in arrange mode it is a card of its own in the one grid. */
function HeadingSlot({ widget, store }: { widget: Widget; store: LookStore }) {
  const arranging = useLook(store) !== null;
  const text = widget.body ?? '';
  if (!arranging) {
    return <HeadingCard text={text} />;
  }
  return (
    <CardFrame store={store} id={widget.id}>
      {() => (
        <section className="flex min-h-0 items-center bg-panel ps-8 pe-3.5 outline-1 outline-seam">
          <h2 className="truncate text-title font-semibold">{text}</h2>
        </section>
      )}
    </CardFrame>
  );
}

/**
 * One run of cards between headings: a board of its own, which arrange mode folds into the one around it. There
 * the cards are also put in reading order, so Tab visits them as they are seen.
 */
function CardRun({ widgets, className, store, render }: { widgets: readonly Widget[]; className: string; store: LookStore; render: (widget: Widget) => ReactNode }) {
  const look = useLook(store);
  const rank = (widget: Widget) => look?.card(widget.id)?.rank ?? 0;
  const ordered = look === null ? widgets : [...widgets].sort((a, b) => rank(a) - rank(b));
  return <div className={look === null ? className : 'contents'}>{ordered.map(render)}</div>;
}

/**
 * The cards as boards, one per run of cards between headings. Only the cards
 * drawn here run, so a tab's queries start when the tab opens.
 */
export function TabBoard({ widgets, layout, filters, onClearFilters, admin, editable, savable, databaseName, store }: TabBoardProps) {
  // Even an alert on an ordinary card pins the whole board, including its other tabs.
  const board = useDashboard(widgets[0]?.dashboard_id ?? 0, false);
  const alertsAllowed = admin && board.isSuccess && !board.data.widgets.some(isPrivateCard) && linkedPair(board.data.filters) === undefined;
  const places = boardPlaces(widgets);
  const lead = leadCard(widgets);
  const alone = aloneOnPhone(widgets);
  const draw = (widget: Widget) => (
    <CardFrame key={widget.id} store={store} id={widget.id}>
      {(look) => (
        <BoardCard
          widget={widget}
          width={look?.width ?? widget.width}
          height={look?.height ?? widget.height}
          layout={layout}
          filters={filters}
          onClearFilters={onClearFilters}
          // A saved question is changed on its own page, which the card opens for who sees its folder.
          editTo={editable && !widget.shared_metric && widget.locked !== true && (widget.question ?? null) === null ? cardEditorPath(widget) : undefined}
          locked={editable && widget.locked === true ? t('lock.card') : undefined}
          questionTo={!isPrivateCard(widget) && widget.question?.open === true ? questionPath(widget.question.id, filters) : undefined}
          savable={!isPrivateCard(widget) && savable(widget)}
          alertsAllowed={alertsAllowed}
          // The project is an admin's concern; a viewer sees the card as part of the board.
          databaseName={admin && !widget.shared_metric ? databaseName(widget.project_id) : null}
          place={places.get(widget.id)}
          lead={widget.id === lead}
          alone={alone.has(widget.id)}
        />
      )}
    </CardFrame>
  );
  const segments = boardSegments(widgets);
  // A run of cards is named by the heading above it, not by its first card, so a save that puts another card
  // first moves none of them to a new element, which would run their queries again.
  const keyOf = (index: number) => {
    const above = segments[index - 1];
    return above?.kind === 'heading' ? `under-${String(above.widget.id)}` : 'top';
  };
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === 'heading' ? (
          <HeadingSlot key={segment.widget.id} widget={segment.widget} store={store} />
        ) : (
          <CardRun
            key={keyOf(index)}
            widgets={segment.widgets}
            className={boardClass(layout, { fit: segment.widgets.some(growsOnPhone) })}
            store={store}
            render={draw}
          />
        ),
      )}
    </>
  );
}
