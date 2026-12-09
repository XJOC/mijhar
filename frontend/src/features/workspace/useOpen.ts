import { useState } from 'react';

export interface Open {
  isOpen: (key: string) => boolean;
  toggle: (key: string) => void;
}

/**
 * Which container rows are open. A chevron choice wins over the default set,
 * and `forced` (a filter is typing) opens everything so a match is never
 * hidden inside a closed row.
 */
export function useOpen(start: ReadonlySet<string>, forced: boolean): Open {
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());
  const isOpen = (key: string) => forced || (choices.get(key) ?? start.has(key));
  const toggle = (key: string) => setChoices((current) => new Map(current).set(key, !isOpen(key)));
  return { isOpen, toggle };
}
