import { useLayoutEffect, useRef, useState, type UIEvent } from 'react';

import type { QueryResult } from '../api/types';
import { rowWindow, scrolledTo, type Viewport } from './DataTableWindow';
import type { ColumnSort } from './tableSort';

// A row with h-11, a header with h-field, and the max-h-96 view. Used until the
// first scroll measures the real ones; the overscan covers a wrong guess.
const FIRST_GUESS: Viewport = { offset: 0, height: 384, rowHeight: 44 };
const FIRST_GUESS_HEAD = 40;
// Rows drawn beyond each edge of the view, so fast scrolling shows no blank rows.
const OVERSCAN_ROWS = 10;

type Box = Pick<HTMLElement, 'offsetHeight'>;

// The sticky header covers the top of the scroll area, so rows start below it.
export function measureView(view: Pick<HTMLElement, 'scrollTop' | 'clientHeight'>, head: Box | null, row: Box | null): Viewport {
  const headHeight = head?.offsetHeight ?? FIRST_GUESS_HEAD;
  const rowHeight = row?.offsetHeight ?? FIRST_GUESS.rowHeight;
  return { offset: view.scrollTop - headHeight, height: view.clientHeight, rowHeight };
}

function follow(view: HTMLElement, head: Box | null, row: Box | null, count: number) {
  return scrolledTo(measureView(view, head, row), count, OVERSCAN_ROWS);
}

/**
 * Calls `measure` now and again whenever `view` changes size. A table laid out
 * in a hidden tab measures zero and draws no rows; when the tab opens, the
 * view's new size measures it again.
 */
export function watchSize(view: Element, measure: () => void): () => void {
  measure();
  const observer = new ResizeObserver(() => measure());
  observer.observe(view);
  return () => observer.disconnect();
}

/** The rows a table draws of its result, and where its view, its header and its first row are measured. */
export function useRowsInView(result: QueryResult, sort: ColumnSort | null) {
  const view = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLTableRowElement>(null);
  const row = useRef<HTMLTableRowElement>(null);
  const [viewport, setViewport] = useState(FIRST_GUESS);
  const count = result.rows.length;

  // A new order is read from its first row, wherever the old one was scrolled to.
  useLayoutEffect(() => {
    if (view.current !== null) {
      view.current.scrollTop = 0;
    }
  }, [sort?.column, sort?.dir]);

  // The first guess is a 24rem view; a taller one, on a page or in a tall card, is
  // measured before the first paint so its lower rows are not blank until a scroll.
  useLayoutEffect(() => {
    const shown = view.current;
    if (shown === null) {
      return undefined;
    }
    return watchSize(shown, () => setViewport(follow(shown, head.current, row.current, count)));
  }, [result, count]);

  const onScroll = (event: UIEvent<HTMLDivElement>) => setViewport(follow(event.currentTarget, head.current, row.current, count));
  return { view, head, row, visible: rowWindow(viewport, count, OVERSCAN_ROWS), onScroll };
}
