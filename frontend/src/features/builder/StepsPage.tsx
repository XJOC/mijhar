import type { ReactNode, Ref } from 'react';

import type { Layout } from '../../api/types';
import { DeskFrame } from './DeskFrame';
import { StepsFaceProvider } from './stepsFace';

interface StepsPageProps {
  /** The organisation's card shape. */
  shape: Layout;
  head: ReactNode;
  /** The database select; null when there is nothing to choose. */
  database: ReactNode;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/** The page a new question is asked on: its steps have it to themselves, over one button that leads to the answer. */
export function StepsPage({ shape, head, database, children, ref }: StepsPageProps) {
  return (
    <StepsFaceProvider value>
      <DeskFrame ref={ref} shape={shape} onBoard={false} head={head} side={null}>
        <div className="flex w-full max-w-[70rem] flex-col gap-7 px-6 pt-6 pb-10 max-phone:gap-6 max-phone:px-3.5 max-phone:pt-4">
          <div className="max-w-sm empty:hidden">{database}</div>
          {children}
        </div>
      </DeskFrame>
    </StepsFaceProvider>
  );
}
