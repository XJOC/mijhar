import type { Widget } from '../../api/types';
import { orderWidgets } from '../dashboards/grid';

/** The board's columns (PROJECT_PLAN.md section 9). */
const COLUMNS = 4;

/** One cell of the edited card's row: a neighbour, or the edited card itself (`widget` null). */
export interface RowCell {
  widget: Widget | null;
  width: number;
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
