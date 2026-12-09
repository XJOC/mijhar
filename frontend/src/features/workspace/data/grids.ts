/**
 * A seamed grid (DESIGN.md, Navigation, Map grids): panels and cells share
 * their seams, and a short last row is its own strip, so no empty cell is
 * drawn. Every cell has its four borders and is pulled 1px over its neighbours'
 * (the grid pads 1px to make room), so a seam is one line and a row that is not
 * full leaves no stray border behind it.
 */
export const seamedGridClass = 'grid ps-px pt-px';

export const seamedCellClass = 'relative -ms-px -mt-px border border-seam bg-panel transition-colors duration-150 ease-standard hover:bg-cell-hover';

/** Databases: three across, two at 1240px and below, one on phones. */
export const PANEL_COLUMNS = 'grid-cols-3 max-sheet:grid-cols-2 max-phone:grid-cols-1';

/** Tables: five across, four at 1240px and below, three at 1060px, one on phones. */
export const CELL_COLUMNS = 'grid-cols-5 max-sheet:grid-cols-4 max-[1060px]:grid-cols-3 max-phone:grid-cols-1';
