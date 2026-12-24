import type { ReactNode, Ref } from 'react';

import type { Layout } from '../../api/types';

// Joined, the question and its answer are one sheet beside the side column, which stays on the frame's ground.
// Spaced, everything stands on that ground and the answer alone is a card. A phone has one column, so its sheet
// holds all.
const SHAPES: Record<Layout, { frame: string; head: string; body: string }> = {
  seamed: { frame: 'max-phone:on-sheet max-phone:bg-panel', head: 'on-sheet bg-panel phone:rounded-ss-sheet', body: 'on-sheet bg-panel' },
  spaced: { frame: '', head: '', body: '' },
};

const GRID =
  'grid h-full min-h-0 grid-cols-[304px_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] max-sheet:grid-cols-[272px_minmax(0,1fr)] max-phone:flex max-phone:h-auto max-phone:min-h-[calc(100dvh-52px)] max-phone:flex-col';

/** Where an editor's side column stands: beside the head and the body alike. */
export const DESK_SIDE = 'col-start-1 row-span-2 row-start-1 flex min-h-0 min-w-0 flex-col';

interface DeskFrameProps {
  /** The organisation's card shape. */
  shape: Layout;
  /** The name and what is done to the whole of what is edited. */
  head: ReactNode;
  side: ReactNode;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * The frame every editor works in, whatever its question is written with (DESIGN.md, Question builder): the side
 * column at inline-start, and beside it the name over the question and its answer.
 */
export function DeskFrame({ shape, head, side, children, ref }: DeskFrameProps) {
  const style = SHAPES[shape];
  return (
    <div ref={ref} data-shape={shape} className={`desk min-w-0 ${style.frame}`}>
      <div className={GRID}>
        <div className={`col-start-2 row-start-1 ${style.head}`}>{head}</div>
        {side}
        {/* What is in it folds by its own width, not the window's. */}
        <div className={`@container col-start-2 row-start-2 flex min-h-0 min-w-0 flex-col overflow-auto max-phone:flex-1 max-phone:overflow-visible ${style.body}`}>
          {children}
        </div>
      </div>
    </div>
  );
}
