import type { ReactNode } from 'react';

import { PanelFrame } from './RowsPanel';

interface RowsStateProps {
  title: string;
  body: string;
  /** Buttons and links under the sentence: back, retry, open the editor. */
  actions: ReactNode;
  /** A failure, announced at once; the other states are read in turn. */
  alert?: boolean;
}

/** A state of the rows page in the table's place: the header and the condition chips stay. */
export function RowsState({ title, body, actions, alert = false }: RowsStateProps) {
  return (
    <PanelFrame>
      <div role={alert ? 'alert' : 'status'} className="flex flex-col items-start gap-2 px-5 py-8">
        <h2 className="text-title font-semibold text-ink">{title}</h2>
        <p className="max-w-prose text-control text-ink-2 text-pretty">{body}</p>
        <div className="mt-2 flex flex-wrap gap-2">{actions}</div>
      </div>
    </PanelFrame>
  );
}
