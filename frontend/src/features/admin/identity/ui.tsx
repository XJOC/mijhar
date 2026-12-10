import type { ReactNode } from 'react';

import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';

const TONES = { info: 'text-ink-2', warn: 'text-warn', bad: 'text-down' } as const;

/** One line under a field: what the value does, a warning, or why it is refused. */
export function Line({ tone = 'info', live, children }: { tone?: keyof typeof TONES; live?: 'polite'; children: ReactNode }) {
  return (
    <p aria-live={live} className={`flex items-start gap-2 text-label text-pretty ${TONES[tone]}`}>
      <Icon name={tone === 'info' ? 'info' : 'warn'} size={14} className="mt-1 shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-label-small text-muted text-pretty">{children}</p>;
}

export const STEP_TITLES = ['identity.step_name', 'identity.step_logo', 'identity.step_color', 'identity.step_charts'] as const satisfies readonly MessageKey[];

/** "التالي: ..." at the foot of an open step. */
export function NextStep({ to, onOpen }: { to: 1 | 2 | 3; onOpen: (step: number) => void }) {
  return (
    <Button className="mt-0.5 self-start" onClick={() => onOpen(to)}>
      {t('identity.next').replace('{step}', t(STEP_TITLES[to]))}
    </Button>
  );
}

export const quietButtonClass =
  'inline-flex h-7 items-center justify-center whitespace-nowrap rounded-sm px-2 text-label text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-disabled:cursor-default aria-disabled:text-muted aria-disabled:hover:bg-transparent';
