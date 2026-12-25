import type { CSSProperties } from 'react';

import type { Layout, VisualConfig, Widget } from '../../api/types';
import type { Cell } from './arrange/placement';
import { isKpiLike } from './cardKind';
import { clampWidth, THIRD } from './units';

// Tailwind scans literal class names, including intermediate drag sizes.
const SPAN_CLASS = [
  'col-span-1', 'col-span-2', 'col-span-3', 'col-span-4', 'col-span-5', 'col-span-6',
  'col-span-7', 'col-span-8', 'col-span-9', 'col-span-10', 'col-span-11', 'col-span-12',
  'col-span-13', 'col-span-14', 'col-span-15', 'col-span-16', 'col-span-17', 'col-span-18',
  'col-span-19', 'col-span-20', 'col-span-21', 'col-span-22', 'col-span-23', 'col-span-24',
] as const;
const ROW_SPAN_CLASS = ['row-span-1', 'row-span-2', 'row-span-3'] as const;

// Only the two loading boards are direct children of busy status containers.
// Their placeholders use four equal tracks until the actual spans arrive.
// Rows have one fixed height (--board-row in tokens.css), so cards in a row line up.
const BOARD_BASE = 'grid grid-cols-24 auto-rows-(--board-row) phone:[[aria-busy=true]>&]:grid-cols-4 max-phone:grid-cols-2';

/**
 * Seamed, the board is part of the page's one sheet: it runs to both edges of
 * the page and its cells share hairlines. Spaced, the cells are cards 20px
 * apart on the frame's ground (DESIGN.md, Layout).
 */
export function boardClass(layout: Layout, options?: { fit: boolean }): string {
  // Reading boards adapt to the space left by the sidebar. Editors and
  // loading placeholders use the full-size proportions at any desktop width.
  const grid = options === undefined ? BOARD_BASE : `${BOARD_BASE} @container/board`;
  const base = options?.fit === true ? `${grid} max-phone:auto-rows-[minmax(var(--board-row),auto)]` : grid;
  return layout === 'spaced' ? `${base} gap-5 max-sheet:gap-4 max-phone:gap-3.5` : `${base} gap-px overflow-hidden border-y border-seam bg-panel -mx-(--page-x,0px)`;
}

/**
 * The box a board's page scrolls in. Joined cells are parts of one white sheet that meets the frame, cards stand on
 * the frame's ground; `--page-x` is its side padding, for a board that runs to both edges.
 */
export function pageBox(layout: Layout): string {
  const shape = layout === 'spaced' ? '' : 'on-sheet phone:rounded-ss-sheet';
  return `${shape} h-full min-w-0 overflow-auto bg-page [--page-x:24px] px-(--page-x) pt-4.5 pb-6 max-phone:h-auto max-phone:overflow-visible max-phone:[--page-x:14px] max-phone:pt-3.5`;
}

/** A cell's surface: a borderless card on the ground, or a part of the sheet that draws its hairline over the 1px gap. */
export function cellFrame(layout: Layout): string {
  return layout === 'spaced' ? 'rounded-sheet data-found:outline-0' : 'outline-1 outline-seam';
}

/** A cell's padding, and the same lengths as variables for a table or a trend that runs to the cell's edges. */
export function cellRoom(layout: Layout): string {
  return layout === 'spaced'
    ? '[--cell-x:20px] [--cell-b:18px] px-(--cell-x) pt-3.5 pb-(--cell-b) max-phone:[--cell-x:16px]'
    : '[--cell-x:24px] [--cell-b:18px] px-(--cell-x) pt-3.5 pb-(--cell-b) max-phone:[--cell-x:14px]';
}

/**
 * Whether a card's content gives its height on phones: a text card takes the
 * height of its text, and a figure card grows when its title or comparison
 * wraps. Every other card fills the rows it has and counts for nothing.
 */
export function growsOnPhone({ chart_type }: Pick<Widget, 'chart_type'>): boolean {
  return chart_type === 'text' || isKpiLike(chart_type);
}

/** Widgets in grid order: by position, then by id, as the server orders them. */
export function orderWidgets<W extends Pick<Widget, 'position' | 'id'>>(widgets: readonly W[]): W[] {
  return [...widgets].sort((a, b) => a.position - b.position || a.id - b.id);
}

/** A card's width on the 24 columns, as the board and the miniature both place it. */
export function columnSpan(width: number): string {
  return SPAN_CLASS[clampWidth(width) - 1] ?? SPAN_CLASS[0];
}

/** A card's height in rows, 1 to 3, as the board and the miniature both place it. */
export function rowSpan(height: number): string {
  const rows = Math.min(Math.max(Math.trunc(height), 1), ROW_SPAN_CLASS.length);
  return ROW_SPAN_CLASS[rows - 1] ?? ROW_SPAN_CLASS[0];
}

/**
 * Whether a card shares its row on a phone: a quarter- or third-width KPI, progress bar or gauge does. A comparison of
 * periods keeps the whole row, because it says in sentences what it compares.
 */
export function halfOnPhone(width: number, kind: Widget['chart_type'], visual?: Pick<VisualConfig, 'period'>): boolean {
  return isKpiLike(kind) && clampWidth(width) <= THIRD && visual?.period === undefined;
}

/**
 * The half cards a phone would leave beside an empty half, the last of an odd number together: each takes its whole row.
 * Cards of different heights fit into one another, so where they are mixed none is widened. `widgets` come in board order.
 */
export function aloneOnPhone(widgets: readonly Pick<Widget, 'id' | 'width' | 'height' | 'chart_type' | 'visual_config'>[]): ReadonlySet<number> {
  const alone = new Set<number>();
  const half = (widget: (typeof widgets)[number] | undefined) => widget !== undefined && halfOnPhone(widget.width, widget.chart_type, widget.visual_config);
  let first = 0;
  widgets.forEach((widget, index) => {
    if (!half(widget)) {
      first = index + 1;
    } else if (!half(widgets[index + 1])) {
      const together = widgets.slice(first, index + 1);
      if (together.length % 2 === 1 && together.every(({ height }) => height === widget.height)) {
        alone.add(widget.id);
      }
    }
  });
  return alone;
}

/** Half or the whole of a board that is not a phone's but has no room for the 24 columns. */
function narrowSpan(width: number, kind: Widget['chart_type']): string {
  return halfOnPhone(width, kind) ? 'phone:@max-[720px]/board:col-span-12' : 'phone:@max-[720px]/board:col-span-24';
}

/** The column span of a widget above phones. */
export function wideSpan(width: number, kind: Widget['chart_type']): string {
  return `${columnSpan(width)} ${narrowSpan(width, kind)}`;
}

/** The column span of a widget: its width on 24 columns, and one or both of the two a phone has (`halfOnPhone`, `aloneOnPhone`). */
export function spanClass(width: number, kind: Widget['chart_type'], visual?: Pick<VisualConfig, 'period'>, alone = false): string {
  const phone = halfOnPhone(width, kind, visual) && !alone ? 'max-phone:col-span-1' : 'max-phone:col-span-2';
  return `${columnSpan(width)} ${phone} ${narrowSpan(width, kind)}`;
}

/**
 * The row span of a widget: its height, 1 to 3 rows; a height outside that is
 * clamped. On phones a one-row funnel gets two, where it draws as rows, and a
 * text card takes the height of its text.
 */
export function rowSpanClass(height: number, kind?: Widget['chart_type']): string {
  const rows = Math.min(Math.max(Math.trunc(height), 1), ROW_SPAN_CLASS.length);
  const span = rowSpan(height);
  if (kind === 'text') {
    return `${span} max-phone:row-span-1`;
  }
  return kind !== undefined && ['funnel', 'pivot', 'waterfall', 'sankey', 'map'].includes(kind) && rows === 1 ? `${span} max-phone:row-span-2` : span;
}

/** A tab is arranged when every card has a place; a tab with one that has none flows as a whole. */
export function isArranged(widgets: readonly Pick<Widget, 'col' | 'row'>[]): boolean {
  return widgets.length > 0 && widgets.every((widget) => widget.col !== null && widget.row !== null);
}

/**
 * The saved cell of each card of an arranged tab, on the board it is drawn on: rows count from the heading above
 * it, which closes the board before. Empty for an unarranged tab, whose cards flow. `widgets` come in board order.
 */
export function boardPlaces(widgets: readonly Pick<Widget, 'id' | 'chart_type' | 'col' | 'row'>[]): ReadonlyMap<number, Cell> {
  const places = new Map<number, Cell>();
  if (!isArranged(widgets)) {
    return places;
  }
  let above = 0;
  for (const { id, chart_type, col, row } of widgets) {
    if (chart_type === 'heading') {
      above = row ?? above;
    } else {
      places.set(id, { col: col ?? 1, row: (row ?? 1) - above });
    }
  }
  return places;
}

/** What puts a card in its cell. Only above 760px: the phone's board reads the cards by `position` instead. */
export function placedProps(place: Cell | undefined): { className: string; style: CSSProperties | undefined } {
  if (place === undefined) {
    return { className: '', style: undefined };
  }
  return {
    className: 'phone:col-start-(--card-col) phone:row-start-(--card-row) phone:@max-[720px]/board:row-start-auto phone:@max-[720px]/board:col-start-auto',
    style: { '--card-col': place.col, '--card-row': place.row } as CSSProperties,
  };
}
