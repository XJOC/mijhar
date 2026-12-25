import type { OutlineCard } from '../../api/navigation';

/** The one quiet mark a cell of the miniature carries, by the kind of card (DESIGN.md, Navigation). */
export type MarkKind = 'figure' | 'line' | 'columns' | 'bars' | 'ring' | 'rules';

export function markOf(type: OutlineCard[2]): MarkKind {
  switch (type) {
    case 'kpi':
    case 'gauge':
    case 'progress':
      return 'figure';
    case 'line':
    case 'area':
    case 'combo':
      return 'line';
    case 'bar':
    case 'waterfall':
      return 'columns';
    case 'hbar':
    case 'sankey':
    case 'funnel':
      return 'bars';
    case 'pie':
      return 'ring';
    case 'pivot':
    case 'map':
    case 'table':
    case 'text':
    case 'heading':
      return 'rules';
  }
}

const COLUMNS = 24;
/** The miniature shows this many rows of the board. */
const ROWS = 3;

/**
 * The cards that start in the rows that show, flowed as the board's grid flows them: each takes the first free place
 * after the one before. A card past them would draw a stripe at the foot, because its rows have no height but its gaps do.
 */
export function cardsInView(outline: readonly OutlineCard[]): OutlineCard[] {
  const taken = new Set<number>();
  const cellsAt = (place: number, width: number, height: number) =>
    Array.from({ length: width * height }, (_, index) => place + Math.floor(index / width) * COLUMNS + (index % width));
  let place = 0;
  return outline.filter(([wide, height]) => {
    const width = Math.min(wide, COLUMNS);
    while ((place % COLUMNS) + width > COLUMNS || cellsAt(place, width, height).some((cell) => taken.has(cell))) {
      place += 1;
    }
    for (const cell of cellsAt(place, width, height)) {
      taken.add(cell);
    }
    return place < ROWS * COLUMNS;
  });
}
