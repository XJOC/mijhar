import type { Widget } from '../../api/types';
import { boxesOf, settle } from '../dashboards/arrange/placement';
import { orderWidgets } from '../dashboards/grid';

/** The board's columns (PROJECT_PLAN.md section 9). */
const COLUMNS = 4;

/** One cell of the edited card's row: a neighbour, or the edited card itself (`widget` null). */
export interface RowCell {
  widget: Widget | null;
  width: number;
  /** A free cell between two cards of an arranged row. */
  gap?: boolean;
}

function clampWidth(width: number): number {
  return Math.min(Math.max(Math.trunc(width), 1), COLUMNS);
}

/**
 * The row the edited card lands in, in board order, with the card at its new
 * width. The cards are walked by position and fill rows of four columns by
 * width; a card that does not fit starts the next row. Height is left out:
 * it decides how tall the row is, not who shares it. A new card (`editedId`
 * null) goes after the last one.
 */
export function editedRow(widgets: readonly Widget[], editedId: number | null, width: number): RowCell[] {
  const cells: RowCell[] = orderWidgets(widgets).map((widget) =>
    widget.id === editedId ? { widget: null, width: clampWidth(width) } : { widget, width: clampWidth(widget.width) },
  );
  if (editedId === null) {
    cells.push({ widget: null, width: clampWidth(width) });
  }
  let row: RowCell[] = [];
  let used = 0;
  for (const cell of cells) {
    if (used + cell.width > COLUMNS) {
      if (row.some((item) => item.widget === null)) {
        return row;
      }
      row = [];
      used = 0;
    }
    row.push(cell);
    used += cell.width;
  }
  return row;
}

/**
 * The edited card's row on an arranged tab: its saved cell, the cards beside it there once the ones it covers
 * have moved, and the free cells between them. A new card gets a row of its own below the last one.
 * `widgets` are the tab's.
 */
export function arrangedRow(widgets: readonly Widget[], editedId: number | null, width: number): RowCell[] {
  const alone = [{ widget: null, width: clampWidth(width) }];
  if (editedId === null) {
    return alone;
  }
  const boxes = settle(boxesOf(orderWidgets(widgets)), editedId, { width });
  const edited = boxes.find((box) => box.id === editedId);
  if (edited === undefined) {
    return alone;
  }
  const cells: RowCell[] = [];
  let next = 1;
  for (const box of boxes.filter((item) => item.row <= edited.row && edited.row < item.row + item.height).sort((a, b) => a.col - b.col)) {
    if (box.col > next) {
      cells.push({ widget: null, width: box.col - next, gap: true });
    }
    cells.push({ widget: box.id === editedId ? null : (widgets.find((widget) => widget.id === box.id) ?? null), width: box.width });
    next = box.col + box.width;
  }
  return cells;
}
