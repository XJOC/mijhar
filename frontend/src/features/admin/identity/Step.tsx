import { useId, type ReactNode } from 'react';

import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';

export interface StepState {
  open: boolean;
  /** Holds a set, valid value. */
  done: boolean;
  /** Holds a refused value. */
  bad: boolean;
  /** Holds something not yet saved. */
  dirty: boolean;
}

interface StepProps extends StepState {
  number: number;
  title: string;
  /** The current value in a few words. */
  summary: string;
  onToggle: () => void;
  children: ReactNode;
}

function circle({ open, done, bad }: StepState): string {
  if (bad) {
    return 'border-down text-down';
  }
  if (open) {
    return 'border-accent bg-accent text-on-accent';
  }
  return done ? 'border-seam-strong text-ink-2' : 'border-seam-strong text-muted';
}

/** One step of the stepper: any one opens directly, so this is not a locked wizard. */
export function Step({ number, title, summary, onToggle, children, ...state }: StepProps) {
  const id = useId();
  const { open, done, bad, dirty } = state;
  const ticked = done && !bad && !open;
  return (
    <section className="border-b border-seam">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={onToggle}
          className="grid w-full grid-cols-[24px_minmax(0,1fr)_auto_14px] items-center gap-3 px-4 py-3 text-start transition-colors duration-150 ease-standard hover:bg-cell-hover"
        >
          <span className={`grid size-6 place-items-center rounded-full border font-figure text-figure-small font-medium transition-colors duration-200 ease-standard ${circle(state)}`}>
            {ticked ? <Icon name="check" size={14} /> : number}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-control font-semibold">
              {title}
              {ticked && <span className="sr-only">{`${t('list.comma')} ${t('identity.done')}`}</span>}
            </span>
            <span className={`truncate text-label-small font-normal ${bad ? 'text-down' : 'text-muted'}`}>{summary}</span>
          </span>
          <span className="flex items-center gap-1.5 whitespace-nowrap text-label-small text-warn">
            {dirty && (
              <>
                <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                {t('identity.unsaved')}
              </>
            )}
          </span>
          <Icon name="chevronDown" size={16} className={`text-muted transition-transform duration-200 ease-standard ${open ? 'rotate-180' : ''}`} />
        </button>
      </h2>
      <div id={id} hidden={!open}>
        <div className="flex animate-swap flex-col gap-2.5 px-4 pt-0.5 pb-4">{children}</div>
      </div>
    </section>
  );
}
