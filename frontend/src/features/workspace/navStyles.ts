/** A row of the tree (DESIGN.md, Navigation): 32px, ink-2, raised panel on hover. */
export const navItemClass =
  'group flex min-h-8 w-full items-center gap-2.5 rounded-sm px-2.5 text-start text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink';

/** The current section: raised panel, ink, weight 500, and its icon in the accent text colour. */
export const sectionItemClass = `${navItemClass} aria-[current=page]:bg-panel-2 aria-[current=page]:font-medium aria-[current=page]:text-ink`;

export const sectionIconClass = 'group-aria-[current=page]:text-accent-text';

/** The current dashboard inside a folder takes the accent wash. */
export const dashboardItemClass = `${navItemClass} aria-[current=page]:bg-accent-wash aria-[current=page]:font-medium aria-[current=page]:text-ink`;

export const groupLabelClass = 'mb-1 px-2.5 text-label text-muted';
