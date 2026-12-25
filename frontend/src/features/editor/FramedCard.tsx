import type { ReactNode } from 'react';

import { useBoardLayout } from '../dashboards/useBoardLayout';
import { PreviewCard } from './PreviewCard';
import { PreviewDrill } from './PreviewDrill';
import { builderState, drawable } from './previewParts';
import type { CardDraft } from './useCardDraft';

/** Where a card's preview stands: in its board's row. */
export interface PreviewFrame {
  render: (card: ReactNode) => ReactNode;
  /** The first card of its board, whose number stands on the brand's colour. */
  leads: boolean;
}

interface FramedCardProps {
  draft: CardDraft;
  frame: PreviewFrame;
  /** Offered with a failed run. */
  onRun?: (() => void) | undefined;
}

/** The card with what the preview brought, placed as its frame has it, and the rows behind a mark pressed on it. */
export function FramedCard({ draft, frame, onRun }: FramedCardProps) {
  const { form, builder } = draft;
  const layout = useBoardLayout();
  const card = (
    <PreviewCard
      form={{ ...drawable(draft), title: draft.name }}
      preview={draft.preview}
      layout={layout}
      lead={frame.leads && form.chart_type === 'kpi'}
      filtered={draft.filtered}
      stale={draft.sqlNewerThanRun}
      onRun={onRun}
      writesSql={draft.access !== 'looks' && !builder.limited}
      builder={builderState(draft)}
      capped={builder.active && builder.capped}
    />
  );
  return <PreviewDrill key={JSON.stringify([form.project_id, form.builder, draft.values])} draft={draft}>{frame.render(card)}</PreviewDrill>;
}
