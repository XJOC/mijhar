import { COLUMNS } from '../../dashboards/units';

// A4 landscape in CSS pixels (96 per inch), and the board's own grid of 24
// columns. The row is the printed page's: 174px, sized to its smaller type,
// while the screen's rows are taller (DESIGN.md, The PDF page).

export const PAGE_WIDTH = 1122.52;
export const PAGE_HEIGHT = 793.7;

export const MARGIN = { top: 34, right: 38, bottom: 50, left: 38 } as const;

/** The area a page's content may fill; takumi draws the footer in the bottom margin. */
export const BODY_WIDTH = Math.floor(PAGE_WIDTH - MARGIN.left - MARGIN.right);
export const BODY_HEIGHT = Math.floor(PAGE_HEIGHT - MARGIN.top - MARGIN.bottom);

export { COLUMNS };
export const ROW_HEIGHT = 174;

/** The first page of a tab carries the whole header; the pages after it a one-line one. */
export const HEADER_FULL = 100;
export const HEADER_COMPACT = 30;

/** A section heading between two boards, and the space under a board. */
export const HEADING_HEIGHT = 40;
export const BLOCK_GAP = 12;

export type BoardLayout = 'seamed' | 'spaced';

/** The gap between cells: a 1px seam, or the spaced layout's 16px, as on screen. */
export function cellGap(layout: BoardLayout): number {
  return layout === 'spaced' ? 16 : 1;
}

/** The tinted ground around spaced cards. Paper stays white elsewhere, so only the board itself takes ink. */
export const GROUND = 12;

/** What a board adds to its cells' width: the ground of spaced cards. A seamed sheet meets both edges. */
export function sideEdge(layout: BoardLayout): number {
  return layout === 'spaced' ? GROUND * 2 : 0;
}

/** What a board adds to its rows' height: the ground, or the hairlines over and under a seamed sheet. */
export function boardEdge(layout: BoardLayout): number {
  return layout === 'spaced' ? GROUND * 2 : 2;
}

/** The width of a card `cols` columns wide, in pixels. */
export function cardWidth(cols: number, layout: BoardLayout): number {
  const gap = cellGap(layout);
  const column = (BODY_WIDTH - sideEdge(layout) - gap * (COLUMNS - 1)) / COLUMNS;
  return column * cols + gap * (cols - 1);
}

/** The height of a card `rows` rows tall, in pixels. */
export function cardHeight(rows: number, layout: BoardLayout): number {
  return ROW_HEIGHT * rows + cellGap(layout) * (rows - 1);
}

/** The height of a board `rows` rows tall, frame included. */
export function boardHeight(rows: number, layout: BoardLayout): number {
  return rows <= 0 ? 0 : cardHeight(rows, layout) + boardEdge(layout);
}

/** The rows that fit in `room` pixels. */
export function rowsIn(room: number, layout: BoardLayout): number {
  const gap = cellGap(layout);
  return Math.max(0, Math.floor((room - boardEdge(layout) + gap) / (ROW_HEIGHT + gap)));
}
