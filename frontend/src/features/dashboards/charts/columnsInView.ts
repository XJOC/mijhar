import { useLayoutEffect, useState, type RefObject } from 'react';

export type Side = 'start' | 'end';

/** A column's sides, in pixels from the edge where the table's rows start. */
interface Edges {
  start: number;
  end: number;
}

export interface ColumnsInView {
  /** The first and the last column whose words are whole between the names and the totals. */
  first: number;
  last: number;
  /** Where the names end and the totals start. */
  from: number;
  to: number;
}

// Every column keeps this much room at either side of its words, so one that goes no further under its neighbour says all of them.
export const OWN_ROOM = 10;

/** The columns that can be read between `from` and `to`; null while all of them are, or where there is no room for even one. */
export function columnsInView(columns: readonly Edges[], from: number, to: number): ColumnsInView | null {
  const whole = columns.flatMap(({ start, end }, index) => (start >= from - OWN_ROOM && end <= to + OWN_ROOM ? [index] : []));
  const [first] = whole;
  const last = whole.at(-1);
  return first === undefined || last === undefined || whole.length === columns.length ? null : { first, last, from, to };
}

/** How much shows of the column that is cut on each side, in pixels. */
export function cutColumns(columns: readonly Edges[], view: ColumnsInView | null): Record<Side, number> {
  if (view === null) return { start: 0, end: 0 };
  const before = columns[view.first - 1];
  const after = columns[view.last + 1];
  return {
    start: before === undefined ? 0 : Math.max(0, before.end - view.from),
    end: after === undefined ? 0 : Math.max(0, view.to - after.start),
  };
}

/**
 * How far to scroll for the nearest column that is not whole on that side to stand beside the names, or beside the
 * totals. A column wider than the view is passed one view at a time.
 */
export function step(side: Side, columns: readonly Edges[], from: number, to: number): number {
  if (side === 'end') {
    const next = columns.find(({ start, end }) => end > to + OWN_ROOM && start > from + OWN_ROOM);
    return Math.min(next?.start ?? to, to) - from;
  }
  const next = columns.filter(({ start, end }) => start < from - OWN_ROOM && end < to - OWN_ROOM).at(-1);
  return Math.max(next?.end ?? from, from) - to;
}

function measured(region: HTMLElement) {
  const box = region.getBoundingClientRect();
  const rtl = getComputedStyle(region).direction === 'rtl';
  const edges = (cell: Element): Edges => {
    const { left, right } = cell.getBoundingClientRect();
    return rtl ? { start: box.right - right, end: box.right - left } : { start: left - box.left, end: right - box.left };
  };
  const names = region.querySelector('[data-names]');
  const totals = region.querySelector('[data-totals]');
  // On a phone the totals are the last column and pass out of the view with the rest.
  const to = Math.min(box.width, totals === null ? box.width : edges(totals).start);
  return { rtl, columns: Array.from(region.querySelectorAll('[data-column-name]'), edges), from: names === null ? 0 : edges(names).end, to };
}

/**
 * Lays the dissolving edges beside `region` over all that shows of the cut columns, whose words are not written, between
 * the names and the totals of the columns. Set on the elements themselves: a scroll moves them at every step, and nothing
 * else is drawn again.
 */
function layEdges(region: HTMLElement, columns: readonly Edges[], view: ColumnsInView | null) {
  const cut = cutColumns(columns, view);
  const head = region.querySelector('thead')?.offsetHeight ?? 0;
  const foot = region.querySelector('tfoot')?.offsetHeight ?? 0;
  for (const side of ['start', 'end'] as const) {
    const edge = region.parentElement?.querySelector<HTMLElement>(`[data-edge="${side}"]`);
    const width = cut[side];
    if (!edge) continue;
    edge.style.insetInlineStart = `${String(side === 'start' ? (view?.from ?? 0) : (view?.to ?? 0) - width)}px`;
    edge.style.inlineSize = `${String(width)}px`;
    edge.style.insetBlockStart = `${String(head)}px`;
    edge.style.blockSize = `${String(Math.max(0, region.clientHeight - head - foot))}px`;
  }
}

/** Scrolls until the nearest column that is out of view on that side stands whole beside the names, or beside the totals. */
export function bringIn(region: HTMLElement, side: Side) {
  const { rtl, columns, from, to } = measured(region);
  const by = step(side, columns, from, to);
  region.scrollBy({ left: rtl ? -by : by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/** Calls `read` now, and again whenever `region` scrolls or changes size, or what it holds does. */
export function watchView(region: HTMLElement, read: () => void): () => void {
  read();
  const observer = new ResizeObserver(read);
  observer.observe(region);
  // Its columns widen when a font arrives.
  if (region.firstElementChild !== null) observer.observe(region.firstElementChild);
  region.addEventListener('scroll', read, { passive: true });
  return () => {
    observer.disconnect();
    region.removeEventListener('scroll', read);
  };
}

/** Which columns of a table that scrolls sideways can be read, and a way to bring in the ones beside them. */
export function useColumnsInView(region: RefObject<HTMLElement | null>, content: unknown) {
  const [view, setView] = useState<ColumnsInView | null>(null);
  useLayoutEffect(() => {
    const element = region.current;
    if (element === null) return undefined;
    return watchView(element, () => {
      const { columns, from, to } = measured(element);
      const next = columnsInView(columns, from, to);
      layEdges(element, columns, next);
      setView((now) => (now?.first === next?.first && now?.last === next?.last && now?.from === next?.from && now?.to === next?.to ? now : next));
    });
  }, [region, content]);
  function reach(side: Side) {
    if (region.current !== null) bringIn(region.current, side);
  }
  return { view, reach };
}
