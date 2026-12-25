import type { ReactNode } from 'react';

import { Icon } from '../../components/icons';

/** One thing that is set about a person or a database: its name, what it is now, and beside that the way to change it. */
export function SettingLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid items-start gap-x-4 border-t border-grid py-2.5 first:border-t-0 phone:grid-cols-[8rem_minmax(0,1fr)]">
      <dt className="flex items-center text-control text-muted phone:min-h-control">{label}</dt>
      <dd className="flex min-h-control min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-control">{children}</dd>
    </div>
  );
}

/** Stands where the control would be, for what an admin cannot do to their own account. */
export function Locked({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-2 text-label text-muted">
      <Icon name="lock" size={16} className="mt-0.75" />
      <span className="text-pretty">{children}</span>
    </span>
  );
}
