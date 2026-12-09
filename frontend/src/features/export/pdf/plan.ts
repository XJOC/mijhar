import { BLOCK_GAP, BODY_HEIGHT, boardHeight, COLUMNS, HEADER_COMPACT, HEADER_FULL, HEADING_HEIGHT, ROW_HEIGHT, rowsIn, type BoardLayout } from './geometry';

/** What the plan needs of a card: how big it is on the board. */
export interface PlanCard {
  kind: 'card';
  id: number;
  cols: number;
  rows: number;
}

/** A section name between two boards; it has no cell. */
export interface PlanHeading {
  kind: 'heading';
  id: number;
}

export type PlanItem = PlanCard | PlanHeading;

/** One tab's cards in board order; `name` is null on a dashboard without tabs. */
export interface PlanTab {
  name: string | null;
  items: readonly PlanItem[];
}

export interface Placed {
  id: number;
  /** Zero-based column and row inside the page's board. */
  col: number;
  row: number;
  cols: number;
  rows: number;
}

export type PageBlock = { kind: 'heading'; id: number } | { kind: 'board'; cards: Placed[]; rows: number };

export interface PlannedPage {
  tab: number;
  /** The first page of its tab: it carries the full header. */
  first: boolean;
  blocks: PageBlock[];
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(Math.trunc(value), low), high);
}

/** The board's own placement: each card takes the first free spot after the one before it, as a CSS grid does. */
class Board {
  private readonly taken: boolean[][] = [];
  private cursor = { row: 0, col: 0 };
  readonly cards: Placed[] = [];

  private free(row: number, col: number, cols: number, rows: number): boolean {
    for (let r = row; r < row + rows; r += 1) {
      for (let c = col; c < col + cols; c += 1) {
        if (this.taken[r]?.[c] === true) {
          return false;
        }
      }
    }
    return true;
  }

  /** Where the card would go, without placing it. */
  find(cols: number, rows: number): { row: number; col: number } {
    for (let row = this.cursor.row; ; row += 1) {
      for (let col = row === this.cursor.row ? this.cursor.col : 0; col + cols <= COLUMNS; col += 1) {
        if (this.free(row, col, cols, rows)) {
          return { row, col };
        }
      }
    }
  }

  place(card: PlanCard, at: { row: number; col: number }): void {
    const cols = clamp(card.cols, 1, COLUMNS);
    const rows = clamp(card.rows, 1, 3);
    for (let r = at.row; r < at.row + rows; r += 1) {
      const line = this.taken[r] ?? [];
      for (let c = at.col; c < at.col + cols; c += 1) {
        line[c] = true;
      }
      this.taken[r] = line;
    }
    this.cursor = { row: at.row, col: at.col + cols };
    this.cards.push({ id: card.id, col: at.col, row: at.row, cols, rows });
  }

  get rows(): number {
    return this.cards.reduce((most, card) => Math.max(most, card.row + card.rows), 0);
  }
}

/**
 * Spreads the cards over A4 pages (docs/design/share.md, "The PDF page"): a
 * card is never cut between pages, a tab starts a new page, and a heading
 * moves to the next page with the card after it.
 */
export function planPages(tabs: readonly PlanTab[], layout: BoardLayout): PlannedPage[] {
  const pages: PlannedPage[] = [];
  tabs.forEach((tab, tabIndex) => {
    if (tab.items.length === 0) {
      return;
    }
    let page: PlannedPage = { tab: tabIndex, first: true, blocks: [] };
    pages.push(page);
    // Pixels left on the page below its blocks so far.
    let room = BODY_HEIGHT - HEADER_FULL;
    let board: Board | null = null;
    let boardRoom = room;

    const closeBoard = () => {
      if (board !== null && board.cards.length > 0) {
        page.blocks.push({ kind: 'board', cards: board.cards, rows: board.rows });
        room = boardRoom - boardHeight(board.rows, layout) - BLOCK_GAP;
      }
      board = null;
    };
    const nextPage = () => {
      closeBoard();
      // A heading left at the foot of the page goes with the card it introduces.
      const last = page.blocks[page.blocks.length - 1];
      const carried = last?.kind === 'heading' ? page.blocks.pop() : undefined;
      page = { tab: tabIndex, first: false, blocks: carried === undefined ? [] : [carried] };
      pages.push(page);
      room = BODY_HEIGHT - HEADER_COMPACT - (carried === undefined ? 0 : HEADING_HEIGHT);
    };

    for (const item of tab.items) {
      if (item.kind === 'heading') {
        closeBoard();
        if (room < HEADING_HEIGHT + ROW_HEIGHT) {
          nextPage();
        }
        page.blocks.push({ kind: 'heading', id: item.id });
        room -= HEADING_HEIGHT;
        continue;
      }
      if (board === null) {
        board = new Board();
        boardRoom = room;
      }
      const cols = clamp(item.cols, 1, COLUMNS);
      const rows = clamp(item.rows, 1, 3);
      let at = board.find(cols, rows);
      if (at.row + rows > rowsIn(boardRoom, layout)) {
        nextPage();
        board = new Board();
        boardRoom = room;
        at = board.find(cols, rows);
      }
      board.place(item, at);
    }
    closeBoard();
  });
  return pages;
}

/**
 * How many rows of a table go on each page when it runs across pages: the
 * first page has less room for the header; every page repeats the column
 * names, so `perFirst` and `perNext` already leave room for them.
 */
export function chunkRows(total: number, perFirst: number, perNext: number): number[] {
  const first = Math.max(perFirst, 1);
  const next = Math.max(perNext, 1);
  const sizes: number[] = [];
  let left = total;
  while (left > 0) {
    const size = Math.min(left, sizes.length === 0 ? first : next);
    sizes.push(size);
    left -= size;
  }
  return sizes.length === 0 ? [0] : sizes;
}
