import { useEffect } from 'react';

/** The mark a click on "show rows" left from, so Back can give it focus again (DESIGN.md, rows page). */
interface ReturnMark {
  dashboardId: number;
  card: number;
  value: string;
}

// One mark at a time and only in memory: a reload or a link from elsewhere has nothing to return to.
let left: ReturnMark | null = null;

export function rememberMark(mark: ReturnMark): void {
  left = mark;
}

// A card's marks appear when its query has run, so the board is watched, for a while only.
const WAIT_MS = 5000;

/** The element to focus in the card: the mark of the value, else the card's first mark or plot. */
export function findMark(root: ParentNode, mark: ReturnMark): HTMLElement | null {
  const card = root.querySelector(`[data-card="${String(mark.card)}"]`);
  const marks = [...(card?.querySelectorAll<HTMLElement>('[data-mark], [role="group"][tabindex]') ?? [])];
  return marks.find((one) => one.dataset.value === mark.value) ?? marks[0] ?? null;
}

/** After Back from the rows page, focus returns to the mark that was used; scroll comes back with the router. */
export function useReturnFocus(dashboardId: number): void {
  useEffect(() => {
    const mark = left;
    left = null;
    if (mark === null || mark.dashboardId !== dashboardId) {
      return undefined;
    }
    const focus = () => {
      const found = findMark(document, mark);
      found?.focus({ preventScroll: true });
      return found !== null;
    };
    if (focus()) {
      return undefined;
    }
    const observer = new MutationObserver(() => {
      if (focus()) {
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = window.setTimeout(() => observer.disconnect(), WAIT_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [dashboardId]);
}
