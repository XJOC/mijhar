/** The rows to draw, and the space the rows above and below them take. */
export interface RowWindow {
  /** Index of the first row to draw. */
  first: number;
  /** One past the last row to draw. */
  last: number;
  /** Height in px of the rows above `first`, not drawn. */
  before: number;
  /** Height in px of the rows from `last` on, not drawn. */
  after: number;
}

export interface Viewport {
  /** How far the rows are scrolled, in px, not counting the header. */
  offset: number;
  height: number;
  rowHeight: number;
}

/**
 * The rows in view plus `overscan` on each side. Every row has the same
 * height (cells do not wrap), so the window is plain arithmetic.
 */
export function rowWindow(viewport: Viewport, count: number, overscan: number): RowWindow {
  const { offset, height, rowHeight } = viewport;
  if (count === 0 || rowHeight <= 0) {
    return { first: 0, last: 0, before: 0, after: 0 };
  }
  const top = Math.max(0, offset);
  const first = Math.min(count, Math.max(0, Math.floor(top / rowHeight) - overscan));
  const last = Math.min(count, Math.ceil((top + height) / rowHeight) + overscan);
  return { first, last, before: first * rowHeight, after: (count - last) * rowHeight };
}

/**
 * A state update to `next` that keeps the old view when both draw the same
 * rows. React then skips the render, so a sideways scroll, or a short one
 * inside the rows already drawn, redraws nothing.
 */
export function scrolledTo(next: Viewport, count: number, overscan: number): (prev: Viewport) => Viewport {
  const to = rowWindow(next, count, overscan);
  return (prev) => {
    const from = rowWindow(prev, count, overscan);
    const same =
      prev.height === next.height && prev.rowHeight === next.rowHeight && from.first === to.first && from.last === to.last;
    return same ? prev : next;
  };
}
