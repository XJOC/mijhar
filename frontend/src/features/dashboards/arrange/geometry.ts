/* From a pointer to a cell or a size on a four-column grid, in either text direction. */
import { COLUMNS, MAX_HEIGHT, type Cell } from './placement';

export interface GridMetrics {
  left: number;
  right: number;
  top: number;
  gap: number;
  rowHeight: number;
  rtl: boolean;
}

export function measureGrid(grid: HTMLElement): GridMetrics {
  const style = getComputedStyle(grid);
  const rect = grid.getBoundingClientRect();
  return {
    left: rect.left,
    right: rect.right,
    top: rect.top,
    gap: Number.parseFloat(style.columnGap) || 0,
    rowHeight: Number.parseFloat(style.gridAutoRows) || 1,
    rtl: style.direction === 'rtl',
  };
}

function columnWidth(grid: GridMetrics): number {
  return (grid.right - grid.left - grid.gap * (COLUMNS - 1)) / COLUMNS;
}

/** The cell under a point; a point past an edge counts as the cell at that edge. */
export function cellAt(grid: GridMetrics, x: number, y: number): Cell {
  const along = grid.rtl ? grid.right - x : x - grid.left;
  const col = Math.floor(along / (columnWidth(grid) + grid.gap)) + 1;
  const row = Math.floor((y - grid.top) / (grid.rowHeight + grid.gap)) + 1;
  return { col: Math.min(Math.max(col, 1), COLUMNS), row: Math.max(row, 1) };
}

/** Where a dragged card would land: the cell under the centre of its first cell. */
export function dragCell(grid: GridMetrics, start: number, top: number): Cell {
  const half = columnWidth(grid) / 2;
  return cellAt(grid, grid.rtl ? start - half : start + half, top + grid.rowHeight / 2);
}

/** The size a card takes when its corner is at a point, from its inline-start edge and top. */
export function sizeAt(grid: GridMetrics, card: { start: number; top: number; col: number }, x: number, y: number): { width: number; height: number } {
  const along = grid.rtl ? card.start - x : x - card.start;
  const width = Math.ceil(along / (columnWidth(grid) + grid.gap));
  const height = Math.ceil((y - card.top) / (grid.rowHeight + grid.gap));
  return {
    width: Math.min(Math.max(width, 1), COLUMNS + 1 - card.col),
    height: Math.min(Math.max(height, 1), MAX_HEIGHT),
  };
}

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

type Placed = Cell & { width: number; height: number };

/**
 * What an arrow key asks of a held card: one cell over, or with Shift one column or row larger or smaller. A
 * card as wide as the board cannot move sideways; null for any other key.
 */
export function keyPatch(key: string, shift: boolean, { col, row, width, height }: Placed, rtl: boolean): Placed | 'wide' | null {
  const arrow = ARROWS[key];
  if (arrow === undefined) {
    return null;
  }
  const along = rtl ? -arrow[0] : arrow[0];
  const down = arrow[1];
  if (shift) {
    return { col, row, width: width + along, height: height + down };
  }
  if (along !== 0 && width === COLUMNS) {
    return 'wide';
  }
  return { col: col + along, row: row + down, width, height };
}
