import { useEffect, type RefObject } from 'react';

/** Scrolls `root` as little as brings its current item into view. False when it has none yet. */
function reveal(root: HTMLElement): boolean {
  const current = root.querySelector('[aria-current]');
  if (current === null) {
    return false;
  }
  // Not `scrollIntoView`: Chrome would then start the first Tab from that item, and not from the top of the page.
  const seen = root.getBoundingClientRect();
  const item = current.getBoundingClientRect();
  root.scrollBy({ top: Math.max(0, item.bottom - seen.bottom) || Math.min(0, item.top - seen.top) });
  return true;
}

/**
 * Scrolls the sidebar so the current item is in view when the page changes.
 * The workspace tree may arrive after the page does, so when the item is not
 * there yet it waits for the first change inside the sidebar that brings it.
 */
export function useRevealCurrent(container: RefObject<HTMLElement | null>, pageKey: string) {
  useEffect(() => {
    const root = container.current;
    if (root === null || reveal(root)) {
      return undefined;
    }
    const observer = new MutationObserver(() => {
      if (reveal(root)) {
        observer.disconnect();
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [container, pageKey]);
}
