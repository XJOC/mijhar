import type { ReactNode } from 'react';

import { Skeleton, SkeletonBar } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import type { Zone } from './columnActions';
import { useStepsFace } from './stepsFace';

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
// share a colour.
const LOOK: Record<StepName, string> = {
  table: '[--step:var(--color-ink)]',
  measure: '[--step:var(--color-step-sum)]',
  breakdown: '[--step:var(--color-step-sum)]',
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

/**
 * One step: its name in its colour, and what is chosen in it. Beside the answer it is a few lines, which a phone has on
 * one. On a page of steps it is a wide bar of its colour.
 */
export function Step(props: StepProps) {
  return useStepsFace() ? <WideStep {...props} /> : <SideStep {...props} />;
}

function WideStep({ name, children, foot }: StepProps) {
  // What it is split by follows what is calculated on one line, after a word that reads on from there.
  const by = name === 'breakdown';
  const place = by ? 'flex-1 max-phone:flex-col phone:gap-4 phone:pt-10' : `flex-col ${name === 'measure' ? 'phone:basis-[calc(50%-2.5rem)]' : ''}`;
  return (
    <section aria-label={t(STEP_TITLE[name])} data-zone={name} className={`flex min-w-0 gap-2 ${place} ${LOOK[name]}`}>
      <h2 className="flex min-h-8 shrink-0 items-center text-title font-bold text-(--step)">{t(by ? 'desk.by' : STEP_TITLE[name])}</h2>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-2 rounded-md bg-(--step)/8 p-4 max-phone:p-3">
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-2">{children}</div>
        {foot}
      </div>
    </section>
  );
}

function SideStep({ name, children, foot }: StepProps) {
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
  return <div className={useStepsFace() ? 'contents' : STEPS}>{children}</div>;
}

/** What is calculated and what it is split by are one thought: one line on a page of steps, and close together elsewhere. */
export function StepPair({ children }: { children: ReactNode }) {
  return <div className={useStepsFace() ? 'flex min-w-0 gap-4 max-phone:flex-col max-phone:gap-3' : 'flex flex-col gap-3.5 max-phone:gap-2.5'}>{children}</div>;
}

/** A group of pills that wrap. */
export function Pills({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 max-phone:gap-x-1.5">{children}</div>;
}

/** The steps while the tables are being read: skeleton bars, and the pickers stay closed. */
export function StepsLoading({ database }: { database?: ReactNode }) {
  const wide = useStepsFace();
  const bar = (name: StepName, lead?: ReactNode) => <Step name={name}>{lead ?? <Skeleton lines={1} />}</Step>;
  return (
    <div aria-busy="true" aria-label={t('builder.loading_schema')} className={wide ? 'contents' : STEPS}>
      {bar('table', database && <Pills>{database}<SkeletonBar className="w-24" /></Pills>)}
      <StepPair>{bar('measure')}{bar('breakdown')}</StepPair>
      {bar('condition')}
      {!wide && bar('sort')}
    </div>
  );
}
