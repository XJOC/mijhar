import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Icon } from '../../components/icons';

interface MessageShellProps {
  backTo: string;
  backLabel: string;
  title: string;
  /** What the reader should know before trusting the figures, under the bar. */
  note?: string;
  children: ReactNode;
}

/** An email on its own: a bar with the way back and the title, whole, then the message. */
export function MessageShell({ backTo, backLabel, title, note, children }: MessageShellProps) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 flex min-h-13 items-center gap-1.5 bg-bg max-phone:top-13">
        <Link to={backTo} aria-label={backLabel} title={backLabel} className="grid size-control place-items-center rounded-md text-ink-2 hover:bg-nav-hover hover:text-ink">
          <Icon name="chevronForward" className="rtl:-scale-x-100" />
        </Link>
        <h1 className="min-w-0 flex-1 text-title font-semibold text-pretty wrap-anywhere">{title}</h1>
      </header>
      {note !== undefined && <p className="pt-1 text-label text-muted text-pretty">{note}</p>}
      <div className="flex-1 pt-4">{children}</div>
    </div>
  );
}
