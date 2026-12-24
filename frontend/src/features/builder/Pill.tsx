import type { MouseEvent, ReactNode } from 'react';

import { Icon } from '../../components/icons';
import { useLink } from './BuilderContext';

interface PillProps {
  /** Ties the pill to the lines of SQL its choice wrote; null for a pill with no lines. */
  linkKey: string | null;
  /** Its editor is open: the pill takes the ink ring. */
  open?: boolean;
  /** The column or filter it names is gone. */
  bad?: boolean;
  /** One of a list that always has an answer, such as the order: a chevron, and nothing to remove. */
  select?: boolean;
  /** Its own "×", named by what it takes away. */
  remove?: { label: string; run: () => void } | undefined;
  onOpen: (anchor: HTMLElement) => void;
  children: ReactNode;
}

// The one ring says the most pressing thing: its editor is open, its column is gone, or its line of SQL is lit.
function ring({ open, bad, lit }: { open: boolean; bad: boolean; lit: boolean }): string {
  if (open) return 'shadow-[inset_0_0_0_2px_var(--color-ink)]';
  if (bad) return 'shadow-[inset_0_0_0_1px_var(--color-down-line)]';
  return lit ? 'shadow-[inset_0_0_0_1px_var(--color-seam-strong)]' : '';
}

const WORDS = 'inline-flex min-h-field min-w-0 items-center gap-2 rounded-sm py-1 ps-3.25 text-start text-control font-semibold hover:bg-nav-hover';

/** One choice of the question, filled: its words open its editor, and its "×" takes it away. */
export function Pill({ linkKey, open = false, bad = false, select = false, remove, onOpen, children }: PillProps) {
  const link = useLink();
  const lit = linkKey !== null && link.lit === linkKey;
  const light = (on: boolean) => () => linkKey !== null && link.setLit(on ? linkKey : null);
  const drop = (event: MouseEvent<HTMLElement>) => {
    // The button goes with its pill, so focus moves first to the one that stays in the row.
    event.currentTarget.closest('[data-zone]')?.querySelector<HTMLElement>('[data-add]')?.focus();
    remove?.run();
  };
  return (
    <span
      onMouseEnter={light(true)}
      onMouseLeave={light(false)}
      onFocus={light(true)}
      onBlur={light(false)}
      className={`inline-flex max-w-full items-stretch rounded-sm transition-shadow duration-150 ease-standard ${bad ? 'bg-down-wash text-down' : 'bg-nav-on'} ${ring({ open, bad, lit })}`}
    >
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={(event) => onOpen(event.currentTarget)} className={`${WORDS} ${remove ? 'pe-1.25' : 'pe-3.25'}`}>
        <span className="min-w-0 wrap-anywhere">{children}</span>
        {select && <Icon name="chevronDown" size={16} />}
      </button>
      {remove && (
        <button type="button" aria-label={remove.label} title={remove.label} onClick={drop} className="grid w-9 shrink-0 place-items-center rounded-sm text-muted hover:bg-nav-hover hover:text-ink max-phone:w-11">
          <Icon name="close" size={16} />
        </button>
      )}
    </span>
  );
}

/** A joining word between names, lighter than what it joins. */
export function Word({ children }: { children: ReactNode }) {
  return <span className="font-normal">{children}</span>;
}

interface AddProps {
  onOpen: (anchor: HTMLElement) => void;
  children: ReactNode;
}

/** "+ حساب آخر": quiet beside the filled pills, it opens a picker. */
export function AddButton({ onOpen, children }: AddProps) {
  return (
    <button
      type="button"
      data-add
      aria-haspopup="dialog"
      onClick={(event) => onOpen(event.currentTarget)}
      className="inline-flex min-h-field items-center gap-2 rounded-sm px-2.75 text-control text-ink-2 transition-colors duration-150 ease-standard hover:bg-nav-hover hover:text-ink"
    >
      <Icon name="plus" size={16} />
      {children}
    </button>
  );
}
