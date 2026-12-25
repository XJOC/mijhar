import type { ReactNode } from 'react';

import { Skeleton } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import type { Zone } from './columnActions';

/** The steps of a question, top to bottom. */
export type StepName = 'table' | Zone;

export const STEP_TITLE: Record<StepName, MessageKey> = {
  table: 'desk.row_table',
  measure: 'desk.row_measure',
  breakdown: 'desk.row_breakdown',
  condition: 'desk.row_condition',
  sort: 'desk.row_sort',
};

// `--step` colours all that stands in a step. What is calculated and what it is split by are one thought, so they
// share a colour and stand closer than the rest.
const LOOK: Record<StepName, string> = {
  table: '[--step:var(--color-ink)]',
  measure: '[--step:var(--color-step-sum)]',
  breakdown: '-mt-2.5 [--step:var(--color-step-sum)] max-phone:mt-0',
  condition: '[--step:var(--color-step-filter)]',
  sort: '[--step:var(--color-ink)]',
};

const STEP = 'flex min-w-0 flex-col gap-2 max-phone:grid max-phone:grid-cols-[5.25rem_minmax(0,1fr)] max-phone:gap-x-2';
const STEPS = 'flex flex-col gap-6 px-5 py-4.5 max-sheet:px-4 max-phone:gap-2.5 max-phone:px-3.5 max-phone:py-3.5';

// On a phone it starts under the pills, and takes the room under the step's name only when its words need it.
const FOOT =
  "max-phone:col-span-2 max-phone:flex max-phone:*:max-w-full max-phone:*:shrink-0 max-phone:before:min-w-0 max-phone:before:basis-[5.75rem] max-phone:before:content-['']";

interface StepProps {
  name: StepName;
  children: ReactNode;
  /** What is done now and then, under what is chosen. */
  foot?: ReactNode;
}

/** One step: its name in its colour, and what is chosen in it. A phone has them on one line, over the answer. */
export function Step({ name, children, foot }: StepProps) {
  return (
    <section aria-label={t(STEP_TITLE[name])} data-zone={name} className={`${STEP} ${LOOK[name]}`}>
      <h2 className="text-control font-bold text-(--step) max-phone:flex max-phone:min-h-field max-phone:items-center max-phone:self-start">{t(STEP_TITLE[name])}</h2>
      <div className="flex min-w-0 flex-col gap-1.5">{children}</div>
      {foot && <div className={FOOT}>{foot}</div>}
    </section>
  );
}

/** The steps, one under another. */
export function Steps({ children }: { children: ReactNode }) {
  return <div className={STEPS}>{children}</div>;
}

/** A group of pills that wrap. */
export function Pills({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 max-phone:gap-x-1.5">{children}</div>;
}

/** The steps while the tables are being read: skeleton bars, and the pickers stay closed. */
export function StepsLoading() {
  return (
    <div aria-busy="true" aria-label={t('builder.loading_schema')} className={STEPS}>
      {(['table', 'measure', 'breakdown', 'condition', 'sort'] as const).map((name) => (
        <Step key={name} name={name}><Skeleton lines={1} /></Step>
      ))}
    </div>
  );
}
