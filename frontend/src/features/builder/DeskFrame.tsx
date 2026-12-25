import type { ReactNode, Ref } from 'react';

import type { Layout } from '../../api/types';

// Joined, the name, the steps and the answer are one sheet parted by hairlines. Spaced, the name stands on the
// ground, and under it the steps and the answer are two cards.
const SHAPES: Record<Layout, { frame: string; head: string; columns: string; body: string }> = {
  seamed: {
    frame: 'on-sheet bg-panel',
    head: 'border-b border-seam pb-3',
    columns: 'phone:[&>aside]:border-e max-phone:[&>aside]:border-b [&>aside]:border-seam',
    body: 'max-phone:overflow-visible',
  },
  spaced: {
    frame: '',
    head: '',
    columns: 'gap-x-5 px-6 pt-3 pb-6 max-phone:gap-y-4 max-phone:px-3.5 max-phone:pb-4 [&>aside]:rounded-sheet [&>aside]:bg-panel',
    body: 'rounded-sheet bg-panel max-phone:overflow-clip',
  },
};

// A card on its board keeps the board's ground around it, and runs to the same edges as the board does.
const BOARD = 'phone:-ms-5 phone:-me-6 max-phone:-mx-3.5 max-phone:overflow-visible';

interface DeskFrameProps {
  /** The organisation's card shape. */
  shape: Layout;
  /** The name and what is done to the whole of what is edited. */
  head: ReactNode;
  /** An `aside`, or nothing, and what is under the name has its whole width. */
  side: ReactNode;
  /** What is edited is a card, shown in its board's row. */
  onBoard: boolean;
  /** What is under the name is as tall as its content, where the shape draws it as a card. */
  hugs?: boolean;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/**
 * The frame every editor works in, whatever its question is written with (DESIGN.md, Question builder): the name
 * across the page, under it what the question is made of at inline-start, and beside that its answer.
 */
export function DeskFrame({ shape, head, side, onBoard, hugs = false, children, ref }: DeskFrameProps) {
  const style = SHAPES[shape];
  return (
    <div ref={ref} data-shape={shape} className={`desk flex min-h-0 min-w-0 flex-col max-phone:min-h-[calc(100dvh-52px)] ${style.frame}`}>
      <div className={style.head}>{head}</div>
      <div className={`grid min-h-0 flex-1 grid-cols-[368px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] max-sheet:grid-cols-[320px_minmax(0,1fr)] max-phone:flex max-phone:flex-col ${style.columns}`}>
        {side}
        {/* What is in it folds by its own width, not the window's. */}
        <div className={`@container ${side === null ? 'col-span-full' : 'col-start-2'} flex min-h-0 min-w-0 flex-col overflow-auto max-phone:flex-1 ${onBoard && shape === 'spaced' ? BOARD : style.body} ${hugs && shape === 'spaced' ? 'max-h-full self-start max-phone:flex-none max-phone:self-auto' : ''}`}>
          {children}
        </div>
      </div>
    </div>
  );
}
