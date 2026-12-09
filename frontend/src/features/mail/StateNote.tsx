import type { ReactNode } from 'react';

interface StateNoteProps {
  title: string;
  glyph: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  /** The error state speaks to a screen reader at once; the others wait to be read. */
  alert?: boolean;
}

/** A seamed sheet with a sentence and a way on: a list's empty, filtered-empty, error and mail-off states. */
export function StateNote({ title, glyph, children = null, actions = null, alert = false }: StateNoteProps) {
  return (
    <div role={alert ? 'alert' : undefined} className="flex flex-col items-start gap-2.5 rounded-md border border-seam bg-panel px-7 py-6 max-phone:px-4">
      <h2 className="flex items-center gap-2 text-title font-semibold">
        {glyph}
        {title}
      </h2>
      {children !== null && <div className="flex max-w-[60ch] flex-col gap-1.5 text-control text-ink-2 text-pretty">{children}</div>}
      {actions !== null && <div className="mt-1 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
