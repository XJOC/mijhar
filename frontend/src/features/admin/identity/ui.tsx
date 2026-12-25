import type { ReactNode } from 'react';

import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';

const TONES = { info: 'text-ink-2', warn: 'text-warn', bad: 'text-down' } as const;

/** One line under a field: what the value does, a warning, or why it is refused. */
export function Line({ tone = 'info', live, children }: { tone?: keyof typeof TONES; live?: 'polite'; children: ReactNode }) {
  return (
    <p aria-live={live} className={`flex items-start gap-2 text-label text-pretty ${TONES[tone]}`}>
      <Icon name={tone === 'info' ? 'info' : 'warn'} size={16} className="mt-1 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-label-small text-muted text-pretty">{children}</p>;
}

export const STEP_TITLES = ['identity.step_name', 'identity.step_logo', 'identity.step_color', 'identity.step_charts', 'identity.step_shape', 'identity.step_currency'] as const satisfies readonly MessageKey[];

/** "التالي: ..." at the foot of an open step. */
export function NextStep({ to, onOpen }: { to: 1 | 2 | 3 | 4 | 5; onOpen: (step: number) => void }) {
  return (
    <Button className="mt-0.5 self-start" onClick={() => onOpen(to)}>
      {t('identity.next').replace('{step}', t(STEP_TITLES[to]))}
    </Button>
  );
}

interface RadioTileProps {
  /** The radio group the tile belongs to. */
  name: string;
  checked: boolean;
  onChoose: () => void;
  title: string;
  hint: string;
  /** A drawing of the choice. */
  children: ReactNode;
}

/** One of a step's two choices: its name, what it does, and how it looks. */
export function RadioTile({ name, checked, onChoose, title, hint, children }: RadioTileProps) {
  return (
    <label
      className={`flex cursor-pointer flex-col gap-1.5 rounded-md border p-3 transition-colors duration-150 ease-standard has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
        checked ? 'border-accent bg-accent-wash shadow-[inset_0_0_0_1px_var(--color-accent)]' : 'border-seam-strong bg-panel hover:border-muted'
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChoose} className="sr-only" />
      <span className="text-label font-medium">{title}</span>
      <span className="text-label-small text-muted">{hint}</span>
      <span className="mt-auto">{children}</span>
    </label>
  );
}

export const quietButtonClass =
  'inline-flex h-option items-center justify-center whitespace-nowrap rounded-sm px-2 text-label text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-disabled:cursor-default aria-disabled:text-muted aria-disabled:hover:bg-transparent';
