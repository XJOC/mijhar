/* One card of the edit page's plan, where the board has it: its name leads to where the card is changed. */
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { Layout, Widget } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { Mark } from '../browse/Mark';
import { markOf, type MarkKind } from '../browse/miniMarks';
import type { Cell } from '../dashboards/arrange/placement';
import { cardOf } from '../dashboards/cardKind';
import { cardEditorPath } from '../dashboards/cardTools';
import { cellFrame, placedProps, rowSpan, wideSpan } from '../dashboards/grid';
import { questionPath } from '../questions/path';
import { cardListTitle, cardTypeLabel } from './cardLabels';

/** The card's editor, or the page of the saved question it shows; null for a card that is not this person's to change. */
function editPath(widget: Widget): string | null {
  if (widget.shared_metric) {
    return null;
  }
  const asked = widget.question ?? null;
  if (asked !== null) {
    return asked.open ? questionPath(asked.id) : null;
  }
  return widget.locked === true ? null : cardEditorPath(widget);
}

/** The card's name, whose link covers what holds it, so the whole tile is pressed. */
export function CardName({ widget, className }: { widget: Widget; className: string }) {
  const title = cardListTitle(widget);
  const to = editPath(widget);
  const look = `min-w-0 self-center font-semibold text-ink ${className}`;
  if (to === null) {
    return (
      <span title={title} className={look}>
        {title}
      </span>
    );
  }
  return (
    <Link
      to={to}
      title={title}
      draggable={false}
      className={`${look} no-underline outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent`}
    >
      {title}
    </Link>
  );
}

/** Its kind, and what a builder should know before opening it: a saved question, an alert's lock, a database not theirs. */
function CardKind({ widget, foreign }: { widget: Widget; foreign: boolean }) {
  const card = cardOf(widget);
  const notes = [
    widget.shared_metric ? t('cardSafety.metric') : null,
    !widget.shared_metric && (widget.question ?? null) !== null ? t('question.saved') : null,
    widget.locked === true ? t('lock.has_alert') : foreign ? t('build.other_database') : null,
  ].filter((note) => note !== null);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-label-small text-muted">
      {card.kind === 'query' ? <ChartTypeIcon type={card.widget.chart_type} size={16} /> : <Icon name={card.widget.chart_type} size={16} />}
      {t(cardTypeLabel(widget))}
      {notes.map((note) => (
        <span key={note} className="before:me-1.5 before:content-['·']">
          {note}
        </span>
      ))}
    </span>
  );
}

// A picture of the drawing's shape in the plan's own greys: in colour it would pass for the card's numbers.
const PICTURE =
  'relative col-span-2 mt-2 me-2 mb-1 min-h-0 min-w-0 text-seam-strong [--mark-x:0px] [--color-accent:var(--color-seam-strong)] [--color-pale:var(--color-seam)] max-phone:hidden';

/** What a tile of two rows or more draws. A number alone has no shape, and one over time has its line. */
function pictureOf(widget: Widget): MarkKind | null {
  const mark = markOf(widget.chart_type);
  if (mark !== 'figure') {
    return mark;
  }
  return widget.visual_config.kpi_mode === 'series' ? 'line' : null;
}

export interface PlanTileProps {
  widget: Widget;
  layout: Layout;
  /** Its saved cell; without one it flows, as on the board. */
  place: Cell | undefined;
  /** The number that stands on the brand's colour. */
  lead: boolean;
  /** Its database is not one this person uses, so only its looks are theirs. */
  foreign: boolean;
  tools: ReactNode;
}

export function PlanTile({ widget, layout, place, lead, foreign, tools }: PlanTileProps) {
  const placed = placedProps(place);
  const picture = widget.height > 1 ? pictureOf(widget) : null;
  return (
    <li
      style={placed.style}
      className={`${placed.className} relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto_minmax(0,1fr)] gap-x-1 py-2.5 ps-4 pe-2 transition-colors duration-150 ease-standard ${cellFrame(layout)} ${wideSpan(widget.width, widget.chart_type)} ${rowSpan(widget.height)} max-phone:col-span-1 max-phone:row-span-1 max-phone:pe-1 ${lead ? 'bg-field *:not-data-tile-tools:on-field **:data-tool:on-field' : 'bg-panel has-[a:hover]:bg-cell-hover'}`}
    >
      <CardName widget={widget} className="line-clamp-2 text-control leading-snug" />
      {tools}
      <CardKind widget={widget} foreign={foreign} />
      {picture !== null && (
        <span aria-hidden="true" className={PICTURE}>
          <Mark kind={picture} />
        </span>
      )}
    </li>
  );
}
