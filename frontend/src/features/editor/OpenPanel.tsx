import type { ComponentProps } from 'react';

import { useBoardLayout } from '../dashboards/useBoardLayout';

/** What a press on the edit page opens under it. The seamed page is one white sheet, so there a line marks its edges. */
export function OpenPanel(props: Omit<ComponentProps<'div'>, 'className'>) {
  const seamed = useBoardLayout() === 'seamed';
  return <div {...props} className={`rounded-sheet bg-panel p-5 outline-none max-phone:p-4 ${seamed ? 'border border-seam-strong' : ''}`} />;
}
