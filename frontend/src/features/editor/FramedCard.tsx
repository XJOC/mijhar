import type { ReactNode } from 'react';

import { useBoardLayout } from '../dashboards/useBoardLayout';
import { AnswerStage } from '../questions/AnswerStage';
import { PreviewCard } from './PreviewCard';
import { PreviewDrill } from './PreviewDrill';
import { builderState, waitingReason } from './previewParts';
import type { StandingAnswer } from './standingAnswer';
import type { CardDraft } from './useCardDraft';

/** Where a card's preview stands: in its board's row. */
export interface PreviewFrame {
  render: (card: ReactNode) => ReactNode;
  /** The first card of its board, whose number stands on the brand's colour. */
  leads: boolean;
}

interface FramedCardProps {
  draft: CardDraft;
  answer: StandingAnswer;
  frame: PreviewFrame;
  /** Offered with a failed run. */
  onRun?: (() => void) | undefined;
}

/** The card with what the preview brought, placed as its frame has it, and the rows behind a mark pressed on it. */
export function FramedCard({ draft, answer, frame, onRun }: FramedCardProps) {
  const { builder } = draft;
  const { form, preview, old } = answer;
  const layout = useBoardLayout();
  const card = (
    <PreviewCard
      form={{ ...form, title: draft.name }}
      preview={preview}
      layout={layout}
      lead={frame.leads && form.chart_type === 'kpi'}
      filtered={draft.filtered}
      stale={old}
      waits={waitingReason(builder) !== null}
      onRun={onRun}
      writesSql={draft.access !== 'looks' && !builder.limited}
      builder={builderState(draft)}
      capped={builder.active && builder.capped}
    />
  );
  return (
    <PreviewDrill draft={draft} answer={answer}>{(behind) => (
      <>
        {behind !== null && <AnswerStage last label={draft.name} answer={form} form="table" drawn shape={layout} className="phone:min-h-120!">{behind}</AnswerStage>}
        <div hidden={behind !== null} className="contents">{frame.render(card)}</div>
      </>
    )}</PreviewDrill>
  );
}
