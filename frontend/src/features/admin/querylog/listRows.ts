import type { KeyboardEvent } from 'react';

// What the two tables of the log share: the shape of a row and how the keyboard walks them.

export const ROW =
  'grid min-h-14 cursor-pointer items-center border-b border-grid transition-colors duration-150 ease-standard hover:bg-cell-hover focus-visible:-outline-offset-2 aria-selected:bg-panel-2 aria-selected:shadow-[inset_0_0_0_1px_var(--color-accent)] @max-[640px]:grid-cols-[minmax(0,1fr)_auto] @max-[640px]:gap-x-3 @max-[640px]:gap-y-0.5 @max-[640px]:px-3.5 @max-[640px]:pt-2.5 @max-[640px]:pb-3';

/** A cell of the wide table; on a narrow list its lines take their own places in the row's three. */
export const CELL = 'grid min-w-0 gap-px px-3 py-2 @max-[640px]:contents';

export const HEAD =
  'sticky top-11 z-2 grid min-h-8.5 items-center border-b border-seam bg-panel text-label font-medium text-muted max-phone:top-24 @max-[640px]:hidden';

export const HEAD_CELL = 'truncate px-3';

export const SORT_BUTTON = 'inline-flex items-center gap-1 font-medium text-ink-2';

/** The arrows, Home and End move between rows; what the row now focused names itself, or null for any other key. */
export function moveRowFocus(event: KeyboardEvent<HTMLElement>): string | null {
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
  if (at < 0 || to === undefined) {
    return null;
  }
  event.preventDefault();
  const next = rows[Math.min(rows.length - 1, Math.max(0, to))] ?? null;
  next?.focus();
  return next?.dataset.row ?? null;
}

/** Enter and Space open the focused row. */
export function opensRow(event: KeyboardEvent<HTMLElement>): boolean {
  if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) {
    return false;
  }
  event.preventDefault();
  return true;
}
