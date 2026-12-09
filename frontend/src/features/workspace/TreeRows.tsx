import type { ReactNode } from 'react';

import { Icon } from '../../components/icons';
import { containerItemClass } from './navStyles';
import type { Trace } from './treeModel';

// The location trace (DESIGN.md, Navigation): a 1px guide at inline-start
// joins each child to its parent with a 10px tick, and the path down to the
// open item is drawn in accent-text. --tick is where the tick meets the line.
const BRANCH =
  "relative ps-3.5 [--tick:16px] max-phone:[--tick:20px] before:absolute before:inset-y-0 before:start-0 before:w-px before:content-[''] after:absolute after:start-0 after:top-(--tick) after:h-px after:w-2.5 after:content-[''] last:before:bottom-auto last:before:h-(--tick)";

// Each state sets both colours, so none of them fights a default of the base.
const TRACE: Record<Trace, string> = {
  none: 'before:bg-seam-strong after:bg-seam-strong',
  pre: 'before:bg-accent-text after:bg-seam-strong',
  on: 'before:bg-[linear-gradient(to_bottom,var(--color-accent-text)_var(--tick),var(--color-seam-strong)_var(--tick))] after:bg-accent-text',
};

/** The children of an open container, each joined to it by the guide line. */
export function Branches({ children }: { children: ReactNode }) {
  return <ul className="ms-3.5">{children}</ul>;
}

export function Branch({ trace, children }: { trace: Trace; children: ReactNode }) {
  return <li className={`${BRANCH} ${TRACE[trace]}`}>{children}</li>;
}

interface ContainerRowProps {
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** A row that holds others: the whole row opens and closes it, and never navigates. */
export function ContainerRow({ open, onToggle, children }: ContainerRowProps) {
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} className={containerItemClass}>
      <Icon name={open ? 'chevronDown' : 'chevronForward'} size={14} className={`text-muted group-hover:text-ink ${open ? '' : 'rtl:-scale-x-100'}`} />
      {children}
    </button>
  );
}
