// What floats over a page is the page's own white behind a strong line, without a shadow (DESIGN.md, Elevation).
export const FLOATING = 'rounded-md border border-seam-strong bg-panel';

/** A menu of rows. */
export const MENU = `${FLOATING} p-1.5 text-ink`;

const ROW =
  'flex w-full gap-3 rounded-sm px-3 text-start text-control text-ink no-underline transition-colors duration-150 ease-standard hover:bg-nav-hover focus-visible:bg-nav-hover disabled:cursor-not-allowed disabled:opacity-60 [&>svg]:shrink-0 [&>svg]:opacity-75';

/** One row of a menu: an icon, its words, and what stands at the row's end. */
export const MENU_ROW = `${ROW} min-h-field items-center py-1.5`;

/** A row whose words take more than one line: its icon stands at the first. */
export const MENU_ROW_TALL = `${ROW} items-start py-2 [&>svg]:mt-1`;
