const ROW =
  'group flex min-h-8 w-full min-w-0 items-center gap-2 rounded-sm pe-2 text-start text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink max-phone:min-h-10';

/** A row of the sidebar (DESIGN.md, Navigation): 32px (40px on phones), ink-2, raised panel on hover. */
export const navItemClass = `${ROW} ps-1.5`;

/** The open dashboard, folder or project takes the accent wash. */
export const leafItemClass = `${navItemClass} aria-[current=page]:bg-accent-wash aria-[current=page]:font-medium aria-[current=page]:text-ink`;

/** A row that stands for a section keeps the wash on the pages under it, which the sidebar does not list. */
export const sectionItemClass = `${leafItemClass} aria-[current=true]:bg-accent-wash aria-[current=true]:font-medium aria-[current=true]:text-ink`;

/**
 * A folder row: a link whose start is kept free for the chevron button laid
 * over it, so the wash of the current page covers the whole row.
 */
export const folderItemClass = `${ROW} ps-6 aria-[current=page]:bg-accent-wash aria-[current=page]:font-medium aria-[current=page]:text-ink`;

/** A project's row: a folder row in the weight of a heading. */
export const projectItemClass = `${ROW} ps-7 font-medium text-ink aria-[current=page]:bg-accent-wash`;

/** A group label such as "المشاريع". */
export const groupHeadClass = 'mb-0.5 flex items-center justify-between ps-2.5 pe-1.5 text-label text-muted';

/** A count at inline-end of a row. */
export const countClass = 'ms-auto font-mono text-mono-small font-normal text-muted';
