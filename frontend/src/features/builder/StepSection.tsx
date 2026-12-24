import type { ReactNode } from 'react';

import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { ROW, ROW_NAME, ROW_TITLE, ROWS } from './RowDrop';

/** A group of pills that wrap. */
export function Pills({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1.5">{children}</div>;
}

/** The four rows while the tables are being read: skeleton bars, and the pickers stay closed. */
export function StepsLoading() {
  return (
    <div aria-busy="true" aria-label={t('builder.loading_schema')} className={ROWS}>
      {Object.values(ROW_TITLE).map((title) => (
        <section key={title} className={`${ROW} items-center`}>
          <h2 className={ROW_NAME}>{t(title)}</h2>
          <div className="flex-1"><Skeleton lines={1} /></div>
        </section>
      ))}
    </div>
  );
}
