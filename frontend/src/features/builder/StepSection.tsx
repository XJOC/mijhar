import type { ReactNode } from 'react';

import { t, type MessageKey } from '../../i18n';
import { Skeleton } from '../../components/Skeleton';
import { useBuilderEnv } from './BuilderContext';
import { StagePreview } from './StagePreview';
import { stageQuery, type Stage } from './stageQuery';

interface StepProps {
  title: MessageKey;
  stage?: Stage | undefined;
  children?: ReactNode;
}

export function StepSection({ title, stage, children }: StepProps) {
  const { def, values } = useBuilderEnv();
  const tone = title === 'builder.step.conditions' ? 'filter' : title === 'builder.step.summary' ? 'summary' : title === 'builder.step.order' ? 'order' : 'data';
  return (
    <section aria-label={t(title)} data-step={tone}
      className="question-step grid grid-cols-[7rem_minmax(0,1fr)_auto] items-center gap-2 border-b border-seam px-6 py-3 max-sheet:px-4 max-phone:grid-cols-[minmax(0,1fr)_auto] max-phone:px-3.5 max-phone:py-2">
      <h2 className="text-control font-semibold">{t(title)}</h2>
      <div className="flex min-w-0 flex-wrap items-center gap-2 max-phone:col-span-2 max-phone:row-start-2">{children}</div>
      {stage !== undefined && <StagePreview key={JSON.stringify([def, values])} query={stageQuery(def, stage)} />}
    </section>
  );
}

/** A group of pills that wrap. */
export function Pills({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-1.5">{children}</div>;
}

/** A small label over a row of pills, such as "احسب". */
export function SubLabel({ children }: { children: ReactNode }) {
  return <span className="text-label text-muted">{children}</span>;
}

/** The four steps while the tables are being read: skeleton bars, and the pickers stay closed. */
export function StepsLoading() {
  const steps: MessageKey[] = ['builder.step.data', 'builder.step.conditions', 'builder.step.summary', 'builder.step.order'];
  return (
    <div aria-busy="true" aria-label={t('builder.loading_schema')}>
      {steps.map((title, index) => (
        <section key={title} className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3 last:border-b-0 max-phone:px-3.5">
          <h2 className="text-label font-medium text-ink-2">{t(title)}</h2>
          <Skeleton lines={index === 0 ? 2 : 1} />
        </section>
      ))}
    </div>
  );
}
