/** A row of the column (DESIGN.md, Navigation): 32px (40px on phones), ink-2, raised panel on hover. */
export const navItemClass =
  'group flex min-h-8 w-full min-w-0 items-center gap-2 rounded-sm ps-1.5 pe-2 text-start text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink max-phone:min-h-10';

/** The open dashboard or table takes the accent wash. */
export const leafItemClass = `${navItemClass} aria-[current=page]:bg-accent-wash aria-[current=page]:font-medium aria-[current=page]:text-ink`;

/** A project, folder or database row: one button that only opens and closes. */
export const containerItemClass = `${navItemClass} font-medium text-ink`;

/** A group label such as "المشاريع", with the link to its map at inline-end. */
export const groupHeadClass = 'mb-0.5 flex items-center justify-between ps-2.5 pe-1.5 text-label text-muted';

export const groupLinkClass = 'text-label-small text-accent-text no-underline hover:underline';

/** A count at inline-end of a row. */
export const countClass = 'ms-auto font-mono text-mono-small font-normal text-muted';
