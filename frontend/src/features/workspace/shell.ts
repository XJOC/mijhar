import { createContext, useContext } from 'react';

/** What the layout tells the page about its column. */
export interface Shell {
  /** A column shows beside the page, so the page foot leaves the credit to the column's foot. */
  columnShown: boolean;
  /** Set only on a work page whose column the person hid: the button that brings it back. */
  showColumn: (() => void) | null;
}

export const ShellContext = createContext<Shell>({ columnShown: false, showColumn: null });

export function useShell(): Shell {
  return useContext(ShellContext);
}
