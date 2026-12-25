import type { MouseEvent, ReactNode } from 'react';

import { Icon } from '../../components/icons';
import { useLink } from './BuilderContext';
import { useStepsFace } from './stepsFace';

interface PillProps {
  /** Ties the pill to the lines of SQL its choice wrote; null for a pill with no lines. */
  linkKey: string | null;
  /** Its editor is open: the pill takes the strong ring. */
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
  if (open) return 'shadow-[inset_0_0_0_2px_var(--step)]';
  if (bad) return 'shadow-[inset_0_0_0_1px_var(--color-down-line)]';
  return lit ? 'shadow-[inset_0_0_0_1px_var(--step)]' : 'hover:shadow-[inset_0_0_0_1px_var(--step)]';
}

const FILL = 'rounded-sm bg-(--step)/15 text-(--step)';
// On a page of steps the bar has the tint already, so what was chosen stands on it filled. The table was chosen before it.
const SOLID = 'rounded-sm bg-(--step) text-panel';
const WORDS = 'inline-flex min-h-field min-w-0 items-center gap-2 rounded-sm py-1 ps-3.25 text-start text-control font-semibold';

/** The pressed button leaves with the change it makes, so focus moves first to the one that stays in the step. */
function focusStays(pressed: HTMLElement) {
  pressed.closest('[data-zone]')?.querySelector<HTMLElement>('[data-add]')?.focus();
}

/** One choice of the question, in its step's colour: its words open its editor, and its "×" takes it away. */
export function Pill({ linkKey, open = false, bad = false, select = false, remove, onOpen, children }: PillProps) {
  const link = useLink();
  const fill = useStepsFace() && !select ? SOLID : FILL;
  const lit = linkKey !== null && link.lit === linkKey;
  const light = (on: boolean) => () => linkKey !== null && link.setLit(on ? linkKey : null);
  const drop = (event: MouseEvent<HTMLElement>) => {
    focusStays(event.currentTarget);
    remove?.run();
  };
  return (
    <span
      onMouseEnter={light(true)}
      onMouseLeave={light(false)}
      onFocus={light(true)}
      onBlur={light(false)}
      className={`inline-flex max-w-full items-stretch transition-shadow duration-150 ease-standard ${bad ? 'rounded-sm bg-down-wash text-down' : fill} ${ring({ open, bad, lit })}`}
    >
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={(event) => onOpen(event.currentTarget)} className={`${WORDS} ${remove ? 'pe-1.25 max-phone:pe-0' : 'pe-3.25'}`}>
        <span className="min-w-0 wrap-anywhere">{children}</span>
        {select && <Icon name="chevronDown" size={16} />}
      </button>
      {remove && (
        <button type="button" aria-label={remove.label} title={remove.label} onClick={drop} className="grid w-9 shrink-0 place-items-center rounded-sm opacity-80 hover:bg-(--step)/8 hover:opacity-100 max-phone:w-11">
          <Icon name="close" size={16} />
        </button>
      )}
    </span>
  );
}

/** What the question holds and this person does not change here: a pill that opens nothing. */
export function StillPill({ children }: { children: ReactNode }) {
  return <span className={`${WORDS} ${FILL} max-w-full pe-3.25 wrap-anywhere`}>{children}</span>;
}

/** A joining word between names, lighter than what it joins. */
export function Word({ children }: { children: ReactNode }) {
  return <span className="font-normal">{children}</span>;
}

const ADD_LOOK = {
  // An empty step is this button alone, as wide as the step, so what comes next is seen before it is read.
  wide: 'w-full px-3.25',
  words: 'px-3.25 max-phone:px-2.5',
  mark: 'w-field justify-center',
} as const;

interface AddProps {
  look: keyof typeof ADD_LOOK;
  onOpen: (anchor: HTMLElement) => void;
  children: string;
}

/** A choice offered before anyone looks for one, which one press makes. */
export function QuickChoice({ onPick, children }: { onPick: () => void; children: ReactNode }) {
  const pick = (event: MouseEvent<HTMLElement>) => {
    focusStays(event.currentTarget);
    onPick();
  };
  return (
    <button type="button" data-quick onClick={pick} className="inline-flex min-h-field min-w-0 items-center rounded-sm border border-(--step)/45 px-3.5 text-start text-control font-semibold text-(--step) transition-colors duration-150 ease-standard hover:border-(--step) hover:bg-(--step)/15">
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </button>
  );
}

/** "+ عدد أو مجموع": opens a picker. Beside a choice it is the mark alone, which says its words to a pointer and a reader. */
export function AddButton({ look, onOpen, children }: AddProps) {
  const alone = look === 'mark';
  return (
    <button
      type="button"
      data-add
      aria-haspopup="dialog"
      title={alone ? children : undefined}
      aria-label={alone ? children : undefined}
      onClick={(event) => onOpen(event.currentTarget)}
      className={`inline-flex min-h-field items-center gap-2 rounded-sm bg-(--step)/8 text-control text-(--step) transition-colors duration-150 ease-standard hover:bg-(--step)/15 ${ADD_LOOK[look]}`}
    >
      <Icon name="plus" size={16} />
      {!alone && children}
    </button>
  );
}
