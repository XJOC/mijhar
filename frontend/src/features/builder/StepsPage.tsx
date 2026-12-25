import type { ReactNode, Ref } from 'react';

import type { Layout } from '../../api/types';
import { DeskFrame } from './DeskFrame';
import { StepsFaceProvider } from './stepsFace';

interface StepsPageProps {
  /** The organisation's card shape. */
  shape: Layout;
  head: ReactNode;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

/** The page a new question is asked on: its steps have it to themselves, over one button that leads to the answer. */
export function StepsPage({ shape, head, children, ref }: StepsPageProps) {
  return (
    <StepsFaceProvider value>
      <DeskFrame ref={ref} shape={shape} onBoard={false} head={head} side={null} hugs>
        <div className="flex flex-col gap-7 px-6 pt-5 pb-7 max-phone:gap-6 max-phone:px-3.5 max-phone:pt-4">
          {children}
        </div>
      </DeskFrame>
    </StepsFaceProvider>
  );
}
