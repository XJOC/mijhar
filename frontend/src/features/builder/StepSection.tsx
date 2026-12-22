import type { ReactNode } from 'react';

import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { ROW_TITLE } from './RowDrop';

/** A group of pills that wrap. */
export function Pills({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 max-phone:max-w-none max-phone:flex-nowrap max-phone:[&>*]:shrink-0">{children}</div>;
}

/** The four rows while the tables are being read: skeleton bars, and the pickers stay closed. */
export function StepsLoading() {
  return (
    <div aria-busy="true" aria-label={t('builder.loading_schema')} className="grid gap-px bg-seam @min-[1060px]:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
      {Object.values(ROW_TITLE).map((title) => (
        <section key={title} className="flex items-center gap-3 bg-panel px-4 py-3">
          <h2 className="w-26 shrink-0 text-control font-semibold text-ink-2">{t(title)}</h2>
          <div className="flex-1"><Skeleton lines={1} /></div>
        </section>
      ))}
    </div>
  );
}
