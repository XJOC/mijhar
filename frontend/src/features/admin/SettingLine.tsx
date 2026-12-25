import type { ReactNode } from 'react';

import { Icon } from '../../components/icons';

/** The lines of a settings page, on one white sheet. */
export function SettingSheet({ children }: { children: ReactNode }) {
  return (
    <dl className="rounded-sheet bg-panel px-5 py-1.5 wrap-anywhere max-phone:px-4 max-phone:[&_button]:h-auto max-phone:[&_button]:min-h-11 max-phone:[&_button]:whitespace-normal">
      {children}
    </dl>
  );
}

/** One thing that is set: its name, what it is now, and beside that the way to change it. */
export function SettingLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid items-start gap-x-4 border-t border-grid py-2.5 first:border-t-0 phone:grid-cols-[8rem_minmax(0,1fr)]">
      <dt className="flex items-center text-control text-muted phone:min-h-control">{label}</dt>
      {/* An unseen item keeps the first row as tall as a button, so a value without one still stands level with its name. */}
      <dd className="flex min-h-control min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-control phone:before:-me-4 phone:before:h-control phone:before:content-['']">{children}</dd>
    </div>
  );
}

/** What a setting does or waits for, under its value and the button. */
export function LineNote({ children }: { children: ReactNode }) {
  return <p className="basis-full text-label text-muted text-pretty">{children}</p>;
}

/** Stands where the control would be, for what cannot be changed from here. */
export function Locked({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-2 text-label text-muted">
      <Icon name="lock" size={16} className="mt-0.75" />
      <span className="text-pretty">{children}</span>
    </span>
  );
}
