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

/** An email on its own: a 52px bar with the way back and the title, then the message. */
export function MessageShell({ backTo, backLabel, title, note, children }: MessageShellProps) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 flex h-13 items-center gap-2.5 border-b border-seam bg-bg px-3">
        <Link to={backTo} aria-label={backLabel} title={backLabel} className="grid size-control place-items-center rounded-sm text-ink-2 hover:bg-panel-2 hover:text-ink">
          <Icon name="chevronForward" className="rtl:-scale-x-100" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-title font-semibold">{title}</h1>
      </header>
      {note !== undefined && <p className="px-5 pt-3 text-label text-muted text-pretty max-phone:px-4">{note}</p>}
      <div className="flex-1 p-5 max-phone:p-0">{children}</div>
    </div>
  );
}
