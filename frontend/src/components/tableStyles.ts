// The outer cells stand on the padding of the card that holds the table, under its title.
const EDGE = 'phone:first:ps-5 phone:last:pe-5';

/** The cells of a plain table outside DataTable (DESIGN.md, Data table): muted header, grid-ruled rows. */
export const headCellClass = `h-field border-b border-seam px-3.5 ${EDGE} text-start text-label font-medium whitespace-nowrap text-muted`;

export const bodyCellClass = `border-b border-grid px-3.5 py-2.5 ${EDGE}`;

/** A row that lights up under the pointer, and drops the last rule so the frame closes the table. */
export const bodyRowClass = 'hover:bg-panel-2 [&:last-child>td]:border-b-0';

export const tableFrameClass = 'overflow-x-auto rounded-sheet bg-panel';
