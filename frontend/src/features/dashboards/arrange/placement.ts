/*
 * Where cards sit on the 24 columns (PROJECT_PLAN.md section 6, `021_board_units.sql`). The board, the arrange
 * mode and the card editor all place cards through this one module; the server only checks what it is sent.
 */
import type { ArrangedWidget, Widget } from '../../../api/types';
import { isArranged } from '../grid';
import { COLUMNS, QUARTER } from '../units';

export { COLUMNS };
export const MAX_HEIGHT = 3;
/** The last row the server stores. */
const MAX_ROW = 10_000;

/** A card's cells: columns and rows count from 1. */
export interface Box extends ArrangedWidget {
  /** A heading spans the board in one row and cannot be sized. */
  heading: boolean;
}

export type Patch = Partial<Pick<Box, 'col' | 'row' | 'width' | 'height'>>;

export interface Cell {
  col: number;
  row: number;
}

type Source = Pick<Widget, 'id' | 'chart_type' | 'width' | 'height' | 'col' | 'row'>;

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(Math.trunc(value), low), high);
}

function covers(box: Box, cell: Cell): boolean {
  return cell.col >= box.col && cell.col < box.col + box.width && cell.row >= box.row && cell.row < box.row + box.height;
}

function hits(a: Box, b: Box): boolean {
  return a.col < b.col + b.width && b.col < a.col + a.width && a.row < b.row + b.height && b.row < a.row + a.height;
}

/** Row by row, from the inline start: the order of the phone's board and of `position`. */
export function readingOrder<B extends Cell>(boxes: readonly B[]): B[] {
  return [...boxes].sort((a, b) => a.row - b.row || a.col - b.col);
}

/** The last row a card reaches, or 0 for no cards. */
export function lastRow(boxes: readonly Box[]): number {
  return boxes.reduce((last, box) => Math.max(last, box.row + box.height - 1), 0);
}

function boxOf(widget: Source, cell: Cell): Box {
  const heading = widget.chart_type === 'heading';
  return {
    id: widget.id,
    col: cell.col,
    row: cell.row,
    width: heading ? COLUMNS : clamp(widget.width, 1, COLUMNS),
    height: heading ? 1 : clamp(widget.height, 1, MAX_HEIGHT),
    heading,
  };
}

/**
 * The places the CSS grid's sparse auto-flow gives cards without one: each card takes the first free spot at or
 * after the one before it, never an earlier gap. A heading closes the board above it and takes a row of its own.
 */
function flow(widgets: readonly Box[]): Box[] {
  const placed: Box[] = [];
  let cursor: Cell = { col: 1, row: 1 };
  for (const widget of widgets) {
    if (widget.heading) {
      const heading = { ...widget, col: 1, row: lastRow(placed) + 1 };
      placed.push(heading);
      cursor = { col: 1, row: heading.row + 1 };
      continue;
    }
    const box = fit({ ...widget, ...cursor }, placed);
    placed.push(box);
    cursor = { col: box.col, row: box.row };
  }
  return placed;
}

function fit(start: Box, placed: readonly Box[]): Box {
  let box = start;
  while (box.col + box.width - 1 > COLUMNS || placed.some((other) => hits(box, other))) {
    box = box.col + box.width > COLUMNS ? { ...box, col: 1, row: box.row + 1 } : { ...box, col: box.col + 1 };
  }
  return box;
}

/** Pack consecutive indicators in their original order. Other cards keep their
 * anchors unless a growing group needs their rows. */
export function matchWidths(boxes: readonly Box[], ids: ReadonlySet<number>, width: number): Box[] {
  if (!boxes.some((box) => ids.has(box.id) && !box.heading && box.width !== width)) return [...boxes];
  if (changedCount(boxes, flow(boxes)) === 0) {
    return flow(boxes.map((box) => ids.has(box.id) && !box.heading ? { ...box, width } : box));
  }
  const placed: Box[] = [];
  let cursor: Cell | null = null;
  let firstRow = 1;
  for (const original of readingOrder(boxes)) {
    const card = { ...original, row: Math.max(firstRow, original.row) };
    if (ids.has(card.id) && !card.heading) {
      const start: Cell = cursor ?? { col: Math.min(card.col, COLUMNS + 1 - width), row: card.row };
      const next = fit({ ...card, ...start, width }, placed);
      placed.push(next);
      cursor = { col: next.col, row: next.row };
    } else {
      cursor = null;
      if (card.heading) {
        card.row = Math.max(card.row, lastRow(placed) + 1);
        firstRow = card.row + 1;
      }
      while (placed.some((other) => hits(card, other))) card.row += 1;
      placed.push(card);
    }
  }
  return placed;
}

/** One tab's cards as boxes: the saved places, else where the flow puts them. `widgets` come in board order. */
export function boxesOf(widgets: readonly Source[]): Box[] {
  const boxes = widgets.map((widget) => boxOf(widget, { col: widget.col ?? 1, row: widget.row ?? 1 }));
  return isArranged(widgets) ? boxes : flow(boxes);
}

/** The patched card, held inside the board: the column is pulled back when the card would pass the end. */
function patched(box: Box, patch: Patch): Box {
  const width = box.heading ? COLUMNS : clamp(patch.width ?? box.width, 1, COLUMNS);
  return {
    ...box,
    width,
    height: box.heading ? 1 : clamp(patch.height ?? box.height, 1, MAX_HEIGHT),
    col: clamp(patch.col ?? box.col, 1, COLUMNS + 1 - width),
    row: clamp(patch.row ?? box.row, 1, MAX_ROW),
  };
}

/** The nearest column of its own rows where a covered card fits, or null. */
function roomBeside(card: Box, boxes: readonly Box[]): number | null {
  const columns = Array.from({ length: COLUMNS + 1 - card.width }, (_, index) => index + 1);
  columns.sort((a, b) => Math.abs(a - card.col) - Math.abs(b - card.col));
  return columns.find((col) => !boxes.some((other) => other.id !== card.id && hits(other, { ...card, col }))) ?? null;
}

/**
 * Moves or sizes one card. Each card it then covers, in reading order, looks for room in its own rows, nearest
 * column first (which is how two cards swap); with none it drops below the card that covered it, and the cards
 * it covers there do the same. Cards only ever drop, so this ends.
 */
export function settle(boxes: readonly Box[], id: number, patch: Patch): Box[] {
  const next = boxes.map((box) => (box.id === id ? patched(box, patch) : { ...box }));
  // A position supplied by a drag or arrow key always wins. Resizing in
  // either editor keeps an automatically laid out board in reading order.
  const resizing = patch.width !== undefined && patch.row === undefined && patch.col === undefined;
  if (resizing && changedCount(boxes, flow(boxes)) === 0) {
    return flow(next);
  }
  const movers = next.filter((box) => box.id === id);
  for (let mover = movers.shift(); mover !== undefined; mover = movers.shift()) {
    const by = mover;
    for (const card of readingOrder(next.filter((box) => box !== by && hits(box, by)))) {
      const col = roomBeside(card, next);
      if (col === null) {
        card.row = by.row + by.height;
        movers.push(card);
      } else {
        card.col = col;
      }
    }
  }
  return next;
}

/** A row with no card in it carries nothing, so it goes when a change lands. */
export function fold(boxes: readonly Box[]): Box[] {
  const used = new Set(boxes.flatMap((box) => Array.from({ length: box.height }, (_, index) => box.row + index)));
  const rows = [...used].sort((a, b) => a - b);
  return boxes.map((box) => ({ ...box, row: rows.indexOf(box.row) + 1 }));
}

/** Every cell with no card, down to `extra` rows below the last one. */
export function freeCells(boxes: readonly Box[], extra: number): Cell[] {
  const cells: Cell[] = [];
  for (let row = 1; row <= lastRow(boxes) + extra; row += 1) {
    for (let col = 1; col <= COLUMNS; col += 1) {
      if (!boxes.some((box) => covers(box, { col, row }))) {
        cells.push({ col, row });
      }
    }
  }
  return cells;
}

/** Combine adjacent empty units into touch targets without covering a card. */
export function freeSlots(boxes: readonly Box[]): (Cell & { width: number })[] {
  const slots: (Cell & { width: number })[] = [];
  for (const cell of freeCells(boxes, 1)) {
    const last = slots.at(-1);
    if (last !== undefined && last.row === cell.row && last.col + last.width === cell.col && last.width < QUARTER) {
      last.width += 1;
    } else {
      slots.push({ ...cell, width: 1 });
    }
  }
  return slots;
}

function samePlace(a: Box, b: Box): boolean {
  return a.col === b.col && a.row === b.row && a.width === b.width && a.height === b.height;
}

/** How many cards sit elsewhere or have another size than in `base`. */
export function changedCount(base: readonly Box[], now: readonly Box[]): number {
  const before = new Map(base.map((box) => [box.id, box]));
  return now.filter((box) => {
    const old = before.get(box.id);
    return old === undefined || !samePlace(old, box);
  }).length;
}
