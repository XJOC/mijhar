import type { ReactNode } from 'react';

import { t, type MessageKey } from '../../i18n';
import { Skeleton } from '../../components/Skeleton';
import { Hint } from './ui';

interface StepProps {
  title: MessageKey;
  /** Before a table is chosen the later steps dim to 55% and say why. */
  dim?: boolean;
  children?: ReactNode;
}

/** One of the four steps: a 13px ink-2 heading over its choices, and a seam below (docs/design/builder.md, Steps). */
export function StepSection({ title, dim = false, children }: StepProps) {
  return (
    <section
      aria-label={t(title)}
      aria-disabled={dim ? true : undefined}
      className={`flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3 last:border-b-0 max-phone:px-3.5 ${dim ? 'opacity-55' : ''}`}
    >
      <h2 className="text-label font-medium text-ink-2">{t(title)}</h2>
      {dim ? <Hint>{t('builder.after_table')}</Hint> : children}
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
