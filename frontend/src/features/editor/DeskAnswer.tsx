import { useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { t } from '../../i18n';
import type { DeskControls } from '../builder/DeskLayout';
import { SettingsToggle } from '../builder/DeskSide';
import { AnswerArea } from './AnswerArea';
import { AnswerLine, Facts } from './AnswerLine';
import { SqlNotes, SqlToggle } from './BuilderQueryPanel';
import { DeskShapes } from './DeskShapes';
import type { PreviewFrame } from './FramedCard';
import { waitingReason } from './previewParts';
import { RunButton } from './RunButton';
import { useStandingAnswer } from './standingAnswer';
import { TableDisplay } from './TableDisplay';
import type { CardDraft } from './useCardDraft';

interface DeskAnswerProps {
  draft: CardDraft;
  runPrimary: boolean;
  frame: PreviewFrame | null;
  desk: DeskControls;
  /** Where the table's own settings are drawn; null while the display settings are shut. */
  slot: HTMLElement | null;
  /** How a copy or a download from "المزيد" went. */
  notice: ReactNode;
}

/** The answer beside the question's steps: one line of tools, what the preview has to say, and the drawing. */
export function DeskAnswer({ draft, runPrimary, frame, desk, slot, notice }: DeskAnswerProps) {
  const { form, preview, builder } = draft;
  const [open, setOpen] = useState(false);
  const id = useId();
  const answer = useStandingAnswer(draft);
  const reason = waitingReason(builder);
  // Before a question's first answer its run stands in the middle of the empty stage. A card's own has no room for it.
  const runs = reason !== null && preview.error === null && (frame !== null || answer.preview.result !== null);
  return (
    <TableDisplay key={form.project_id} draft={draft} answer={answer} onColumn={desk.onColumn}>{(controls) => (
      <>
        {slot !== null && createPortal(controls, slot)}
        <AnswerLine
          views={<DeskShapes draft={draft} />}
          says={<>
            {frame === null && <Facts draft={draft} answer={answer} />}
            {runs && <RunButton onRun={draft.run} pending={preview.pending} primary={runPrimary} disabled={!builder.runnable} className="max-phone:h-11" />}
          </>}
        >
          <SettingsToggle settings={desk.settings} />
          <SqlToggle builder={builder} open={open} id={id} onToggle={() => setOpen(!open)} />
          {desk.more}
        </AnswerLine>
        {frame !== null && reason !== null && <p className="px-6 pb-2 text-label text-muted text-pretty max-phone:px-4">{t(reason)}</p>}
        {/* A question's stage gives the reason of a failure itself; a card on its board has no room for it. */}
        <SqlNotes builder={builder} error={frame === null ? null : preview.error} onRun={draft.run} open={open} id={id} />
        {notice && <div className="px-6 pb-2 max-phone:px-4">{notice}</div>}
        <AnswerArea draft={draft} answer={answer} frame={frame} />
      </>
    )}</TableDisplay>
  );
}
