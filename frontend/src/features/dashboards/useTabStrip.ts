import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

import type { Tab } from '../../api/types';

export interface StripEdges {
  /** The names do not fit, so the strip scrolls and the "all tabs" button shows. */
  over: boolean;
  /** More tabs lie past the start edge. */
  start: boolean;
  /** More tabs lie past the end edge. */
  end: boolean;
}

const NO_EDGES: StripEdges = { over: false, start: false, end: false };
// A scroll closer than this to an edge counts as being at it.
const EDGE_SLACK = 2;

/** Which edges of the strip have more tabs behind them, kept current as the strip scrolls and resizes. */
export function useStripEdges(list: RefObject<HTMLElement | null>, tabs: readonly Tab[]): StripEdges {
  const [edges, setEdges] = useState(NO_EDGES);
  useEffect(() => {
    const element = list.current;
    if (element === null) {
      return undefined;
    }
    const measure = () => {
      const over = element.scrollWidth > element.clientWidth + 1;
      const scrolled = Math.abs(element.scrollLeft);
      const room = element.scrollWidth - element.clientWidth;
      const next = { over, start: over && scrolled > EDGE_SLACK, end: over && scrolled < room - EDGE_SLACK };
      setEdges((current) => (current.over === next.over && current.start === next.start && current.end === next.end ? current : next));
    };
    // A tab's own width changes when the font arrives, so each one is watched, not only the strip.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of element.children) {
      observer.observe(child);
    }
    element.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', measure);
    };
  }, [list, tabs]);
  return edges;
}

/**
 * Lays the accent underline under the open tab and slides it there. Offsets
 * ignore transforms and scrolling, so the tab and the underline share one
 * frame in either text direction. The first placement does not animate.
 */
export function useInk(openId: number, tabs: readonly Tab[]) {
  // The hook owns both elements, so it may move the underline itself.
  const list = useRef<HTMLDivElement>(null);
  const ink = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  useLayoutEffect(() => {
    const strip = list.current;
    const mark = ink.current;
    if (strip === null || mark === null) {
      return undefined;
    }
    const place = () => {
      const tab = strip.querySelector<HTMLElement>('[aria-selected="true"]');
      if (tab === null) {
        return;
      }
      if (!placed.current) {
        mark.style.transition = 'none';
      }
      mark.style.width = `${String(tab.offsetWidth)}px`;
      mark.style.transform = `translateX(${String(tab.offsetLeft + tab.offsetWidth - (mark.offsetLeft + mark.offsetWidth))}px)`;
      if (!placed.current) {
        // Reading the layout makes the move above land before the transition returns.
        mark.getBoundingClientRect();
        mark.style.transition = '';
        placed.current = true;
      }
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [openId, tabs]);
  return { list, ink };
}
