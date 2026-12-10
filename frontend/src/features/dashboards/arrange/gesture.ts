/*
 * One press on a card, a map block or a resize corner, followed to its release. A press that moves more than
 * 4px is a drag; one that does not is a click. Escape and a cancelled pointer put everything back.
 */
import { createGhost, type Ghost } from './dragGhost';
import { dragCell, measureGrid, sizeAt } from './geometry';
import type { Box } from './placement';
import type { SessionAction } from './session';

const DRAG_AFTER_PX = 4;

export interface GestureTarget {
  box: Box;
  /** The card's frame or its map block. */
  element: HTMLElement;
  /** The grid it is dragged on: the board or the map. */
  grid: HTMLElement;
  kind: 'move' | 'size';
  onMap: boolean;
}

export interface GestureHandlers {
  act: (action: SessionAction) => void;
  /** A press that never became a drag. */
  clicked: () => void;
  landed: () => void;
  abandoned: () => void;
}

export interface Gesture {
  /** The picture under the pointer, once the press has become a drag. */
  ghost: () => Ghost | null;
  /** Ends it without landing, as when the page is left in the middle of a drag. */
  cancel: () => void;
}

interface Point {
  x: number;
  y: number;
}

/** Where the press began, and the pointer's offset inside the element then, which a later scroll does not change. */
interface Press extends Point {
  start: number;
  top: number;
}

/** Where the pointer asks the card to be, or how large. */
function patchFor(target: GestureTarget, press: Press, at: Point) {
  const grid = measureGrid(target.grid);
  const rect = target.element.getBoundingClientRect();
  if (target.kind === 'size') {
    return sizeAt(grid, { start: grid.rtl ? rect.right : rect.left, top: rect.top, col: target.box.col }, at.x, at.y);
  }
  return dragCell(grid, at.x - press.start, at.y - press.top);
}

/** The window's side of a gesture, all of it gone with one abort. */
function listen(signal: AbortSignal, on: { move: (at: Point) => void; release: () => void; cancel: () => void; scroll: () => void }): void {
  const options = { signal };
  window.addEventListener('pointermove', (move) => on.move({ x: move.clientX, y: move.clientY }), options);
  window.addEventListener('pointerup', on.release, options);
  window.addEventListener('pointercancel', on.cancel, options);
  window.addEventListener('keydown', (key) => key.key === 'Escape' && on.cancel(), options);
  // The board moving under a still pointer changes the cell below it.
  window.addEventListener('scroll', on.scroll, { ...options, capture: true });
}

export function startGesture(target: GestureTarget, event: Pick<PointerEvent, 'clientX' | 'clientY'>, handlers: GestureHandlers): Gesture {
  // A card caught while it still glides to its cell would be measured on the way there.
  target.element.getAnimations?.().forEach((glide) => glide.finish());
  const rect = target.element.getBoundingClientRect();
  const rtl = getComputedStyle(target.element).direction === 'rtl';
  const press = {
    x: event.clientX,
    y: event.clientY,
    start: event.clientX - (rtl ? rect.right : rect.left),
    top: event.clientY - rect.top,
  };
  let dragging = false;
  let ghost: Ghost | null = null;
  let last: Point = press;
  const abort = new AbortController();

  function end() {
    abort.abort();
    ghost?.remove();
    ghost = null;
  }
  function begin() {
    dragging = true;
    ghost = target.kind === 'move' ? createGhost(target.element, !target.onMap) : null;
    handlers.act({ type: 'hold', id: target.box.id, how: target.kind === 'move' ? 'drag' : 'resize' });
  }
  function follow(at: Point) {
    last = at;
    if (!dragging && (target.kind === 'size' || Math.hypot(at.x - press.x, at.y - press.y) > DRAG_AFTER_PX)) {
      begin();
    }
    if (dragging) {
      ghost?.move(at.x - press.x, at.y - press.y);
      handlers.act({ type: 'try', patch: patchFor(target, press, at) });
    }
  }
  function cancel() {
    const was = dragging;
    end();
    if (was) {
      handlers.act({ type: 'abandon' });
      handlers.abandoned();
    }
  }

  function release() {
    end();
    if (dragging) {
      handlers.act({ type: 'drop' });
      handlers.landed();
    } else {
      handlers.clicked();
    }
  }

  listen(abort.signal, { move: follow, release, cancel, scroll: () => dragging && follow(last) });
  return { ghost: () => ghost, cancel };
}
