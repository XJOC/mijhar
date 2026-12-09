import { useEffect, type RefObject } from 'react';

/**
 * Scrolls the sidebar so the current item is in view when the page changes.
 * The tables of a database arrive after the page does, so when the item is not
 * there yet it waits for the first change inside the sidebar that brings it.
 */
export function useRevealCurrent(container: RefObject<HTMLElement | null>, pageKey: string) {
  useEffect(() => {
    const root = container.current;
    if (root === null) {
      return undefined;
    }
    const reveal = () => {
      const current = root.querySelector('[aria-current="page"]');
      current?.scrollIntoView({ block: 'nearest' });
      return current !== null;
    };
    if (reveal()) {
      return undefined;
    }
    const observer = new MutationObserver(() => {
      if (reveal()) {
        observer.disconnect();
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [container, pageKey]);
}
