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
const OWN_ROOM = 10;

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

// How far in from an edge a cut column dissolves at most.
const DISSOLVE = 48;

/**
 * Lays the dissolving edges beside `region` over what shows of the cut columns, between the names and the totals of the
 * columns. Set on the elements themselves: a scroll moves them at every step, and nothing else is drawn again.
 */
function layEdges(region: HTMLElement, columns: readonly Edges[], view: ColumnsInView | null) {
  const cut = cutColumns(columns, view);
  const head = region.querySelector('thead')?.offsetHeight ?? 0;
  const foot = region.querySelector('tfoot')?.offsetHeight ?? 0;
  for (const side of ['start', 'end'] as const) {
    const edge = region.parentElement?.querySelector<HTMLElement>(`[data-edge="${side}"]`);
    const width = Math.min(cut[side], DISSOLVE);
    if (!edge) continue;
    edge.style.insetInlineStart = `${String(side === 'start' ? (view?.from ?? 0) : (view?.to ?? 0) - width)}px`;
    edge.style.inlineSize = `${String(width)}px`;
    edge.style.insetBlockStart = `${String(head)}px`;
    edge.style.blockSize = `${String(Math.max(0, region.clientHeight - head - foot))}px`;
  }
}

/** Which columns of a table that scrolls sideways can be read, and a way to bring in the ones beside them. */
export function useColumnsInView(region: RefObject<HTMLElement | null>, content: unknown) {
  const [view, setView] = useState<ColumnsInView | null>(null);
  useLayoutEffect(() => {
    const element = region.current;
    if (element === null) return undefined;
    const read = () => {
      const { columns, from, to } = measured(element);
      const next = columnsInView(columns, from, to);
      layEdges(element, columns, next);
      setView((now) => (now?.first === next?.first && now?.last === next?.last && now?.from === next?.from && now?.to === next?.to ? now : next));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    // Its columns widen when a font arrives.
    if (element.firstElementChild !== null) observer.observe(element.firstElementChild);
    element.addEventListener('scroll', read, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', read);
    };
  }, [region, content]);
  /** Scrolls until the nearest column that is out of view on that side stands whole beside the names, or beside the totals. */
  function reach(side: Side) {
    if (region.current === null || view === null) return;
    const { rtl, columns, from, to } = measured(region.current);
    const next = side === 'end' ? columns[view.last + 1] : columns[view.first - 1];
    if (next === undefined) return;
    const by = side === 'end' ? next.start - from : next.end - to;
    region.current.scrollBy({ left: rtl ? -by : by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  return { view, reach };
}
