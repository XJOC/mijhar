import type { KeyboardEvent } from 'react';

/** A menu's rows in the order they are read: its links and buttons, without one that is turned off or not drawn. */
function rowsOf(menu: HTMLElement): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>('a, button')].filter((row) => !row.matches(':disabled') && row.getClientRects().length > 0);
}

/** Focus enters a menu as it opens, so the arrow keys work at once: its first row, or the menu itself while its rows are on their way. */
export function enterMenu(menu: HTMLElement) {
  // One that is opened again can still be scrolled to the row it was left at.
  menu.scrollTop = 0;
  (rowsOf(menu)[0] ?? menu).focus({ preventScroll: true });
}

/** Moves focus through a menu's rows with the arrow keys, wrapping at both ends. */
export function moveMenuFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
    return;
  }
  event.preventDefault();
  const rows = rowsOf(event.currentTarget);
  const at = rows.indexOf(document.activeElement as HTMLElement);
  const next = event.key === 'ArrowDown' ? at + 1 : Math.max(at, 0) - 1;
  rows.at(next % rows.length)?.focus();
}
