const ROW =
  'group flex min-h-control w-full min-w-0 items-center gap-2 rounded-md pe-2 text-start text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-nav-hover hover:text-ink max-phone:min-h-11';

/** A row of the sidebar (DESIGN.md, Navigation): 40px (44px on phones), ink-2, a faint fill on hover. */
const PLACE = `${ROW} ps-2 font-medium`;
export const navItemClass = `${PLACE} max-phone:[&>svg]:size-5`;

/** The open dashboard, folder or project: a neutral fill and ink, so the brand's colour stays with the answers. */
export const leafItemClass = `${PLACE} max-phone:[&>svg]:size-5.5 aria-[current=page]:bg-nav-on aria-[current=page]:font-semibold aria-[current=page]:text-ink`;

/** A row that stands for a section keeps the wash on the pages under it, which the sidebar does not list. */
export const sectionItemClass = `${leafItemClass} aria-[current=true]:bg-nav-on aria-[current=true]:font-semibold aria-[current=true]:text-ink`;

/**
 * A folder row: a link whose start is kept free for the chevron button laid
 * over it, so the wash of the current page covers the whole row.
 */
export const folderItemClass = `${ROW} ps-6 max-phone:ps-11 font-medium max-phone:[&>svg]:size-5.5 aria-[current=page]:bg-nav-on aria-[current=page]:font-semibold aria-[current=page]:text-ink`;

/** A project's row: a folder row in the weight of a heading. */
export const projectItemClass = `${ROW} ps-7 max-phone:ps-11 font-semibold text-ink aria-[current=page]:bg-nav-on`;

/** A group label such as "المشاريع". */
export const groupHeadClass = 'mb-1.5 flex items-center justify-between ps-2 pe-1.5 text-label font-medium text-muted';

/** A count at inline-end of a row; the open row's fill asks for a darker one. */
export const countClass = 'ms-auto font-figure text-figure-small font-normal text-muted group-aria-[current=page]:text-ink-2';
