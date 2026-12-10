import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { useLook, type CardLook, type LookStore } from './store';

// Outside arrange mode these wrappers take no box. Without tabs a leading heading is not the first thing on the
// page, so it keeps the room above it that it had before the wrapper.
const PASSIVE = 'contents';
const UNTABBED = 'contents [&>h2:first-child]:mt-6.5 max-phone:[&>h2:first-child]:mt-5.5';

/** The place of the board that arrange mode takes over: one grid for every card of the tab. */
export function BoardHost({ store, tabbed, children }: { store: LookStore; tabbed: boolean; children: ReactNode }) {
  const look = useLook(store);
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (grid.current !== null) {
      look?.settled(grid.current);
    }
  }, [look]);
  return (
    <div className={look?.stage ?? PASSIVE}>
      {look?.before}
      <div ref={grid} data-board="" className={look?.grid ?? (tabbed ? PASSIVE : UNTABBED)}>
        {children}
        {look?.after}
      </div>
    </div>
  );
}

/**
 * Around one card, in and out of arrange mode, so entering it moves no card to another element. Inside the mode
 * the card itself takes no pointer or focus: its frame does.
 */
export function CardFrame({ store, id, children }: { store: LookStore; id: number; children: (look: CardLook | null) => ReactNode }) {
  const look = useLook(store)?.card(id) ?? null;
  return (
    <div {...(look?.frame ?? { className: PASSIVE })}>
      <div className={PASSIVE} inert={look !== null}>
        {children(look)}
      </div>
      {look?.overlay}
    </div>
  );
}
