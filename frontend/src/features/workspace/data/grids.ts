import type { Layout } from '../../../api/types';
import { useBoardLayout } from '../../dashboards/useBoardLayout';

// Seamed: panels share their seams. Every cell has its four borders and is
// pulled 1px over its neighbours' (the grid pads 1px to make room), so a seam
// is one line, and a short last row is its own strip with no empty cell drawn.
// Spaced: borderless cards on the frame's ground, 20px apart, as on a spaced board.
const SHAPES: Record<Layout, { grid: string; cell: string }> = {
  seamed: { grid: 'grid ps-px pt-px', cell: '-ms-px -mt-px border border-seam' },
  spaced: { grid: 'grid gap-5 max-sheet:gap-4 max-phone:gap-3.5', cell: 'rounded-sheet' },
};

const CELL = 'relative bg-panel transition-colors duration-150 ease-standard hover:bg-cell-hover';

/**
 * The grid and the cell of home, a folder page, the databases and a database's
 * tables, in the organization's card shape (DESIGN.md, Navigation, Map grids).
 */
export function useGridShape(): { grid: string; cell: string } {
  const { grid, cell } = SHAPES[useBoardLayout()];
  return { grid, cell: `${CELL} ${cell}` };
}

/** Tables and databases: five across, four at 1240px and below, three at 1060px, one on phones. */
export const CELL_COLUMNS = 'grid-cols-5 max-sheet:grid-cols-4 max-[1060px]:grid-cols-3 max-phone:grid-cols-1';
