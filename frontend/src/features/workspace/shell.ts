import { createContext, useContext } from 'react';

/** What the layout tells the page about its column. */
export interface Shell {
  /** A column shows beside the page, so the page foot leaves the credit to the column's foot. */
  columnShown: boolean;
  /** Set only on a work page whose column the person hid: the button that brings it back. */
  showColumn: (() => void) | null;
}

/**
 * For a bar held at the end of the page. The page scrolls inside a 24px padding there, so a bar that stops at that padding
 * leaves a strip of the form showing under it. A phone scrolls the whole document and has no such padding.
 */
export const PAGE_END = 'sticky bottom-0 phone:-bottom-6';

export const ShellContext = createContext<Shell>({ columnShown: false, showColumn: null });

export function useShell(): Shell {
  return useContext(ShellContext);
}
