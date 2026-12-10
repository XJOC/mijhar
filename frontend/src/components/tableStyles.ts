/** The cells of a plain table outside DataTable (DESIGN.md, Data table): muted header, grid-ruled rows. */
export const headCellClass = 'h-field border-b border-seam px-3.5 text-start text-label font-medium whitespace-nowrap text-muted';

export const bodyCellClass = 'border-b border-grid px-3.5 py-2.5';

/** A row that lights up under the pointer, and drops the last rule so the frame closes the table. */
export const bodyRowClass = 'hover:bg-panel-2 [&:last-child>td]:border-b-0';

export const tableFrameClass = 'overflow-x-auto rounded-md border border-seam bg-panel';
