// "ملء الشاشة": the board without the frame around it. The whole document goes full screen and the frame is left
// undrawn, so menus, dialogs and toasts, which live outside the board, are still seen. Where the browser has no
// Fullscreen API, as on an iPhone, the same view fills the page.

import { useEffect, useSyncExternalStore } from 'react';

/** The address of the board that fills the screen; another page is never drawn without its frame. */
let filled: string | null = null;
/** The browser's full screen is ours, so leaving it leaves the view too. */
let native = false;
const listeners = new Set<() => void>();

function set(next: string | null) {
  filled = next;
  document.documentElement.toggleAttribute('data-full-board', next !== null);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function enterFullBoard(pathname: string) {
  set(pathname);
  if (document.documentElement.requestFullscreen === undefined) return;
  // Refused, the view still fills the page.
  document.documentElement.requestFullscreen().then(() => (native = true)).catch(() => undefined);
}

function leaveFullBoard() {
  native = false;
  set(null);
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

/** Leaves by the reader's own act. What held the focus may be gone with the view; the control that opened it, drawn again, takes it back. */
export function leaveToBoard() {
  leaveFullBoard();
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-display] button')?.focus();
  });
}

export function useFullBoard(pathname: string): boolean {
  return useSyncExternalStore(subscribe, () => filled, () => null) === pathname;
}

/** Whether Escape belongs to something open over the board, which it closes first. */
function somethingOpen(): boolean {
  // A card's menu is a native popover, which carries none of the other marks.
  return document.querySelector('dialog[open], [role="menu"], [aria-expanded="true"][aria-controls], [popover]:popover-open') !== null;
}

/** The ways out, held by the frame: Escape, the browser's own, and going to another page. */
export function useFullBoardExits(pathname: string) {
  useEffect(() => {
    if (filled !== null && filled !== pathname) leaveFullBoard();
  }, [pathname]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && filled !== null && !somethingOpen()) leaveToBoard();
    };
    const onChange = () => {
      if (native && !document.fullscreenElement) leaveToBoard();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onChange);
    };
  }, []);
}
