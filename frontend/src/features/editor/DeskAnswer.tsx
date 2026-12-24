import { useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { DeskControls } from '../builder/DeskLayout';
import { SettingsToggle } from '../builder/DeskSide';
import { NAMED_ACTION } from '../dashboards/cardTools';
import { AnswerArea } from './AnswerArea';
import { SqlNotes, SqlToggle } from './BuilderQueryPanel';
import { DeskShapes } from './DeskShapes';
import type { PreviewFrame } from './FramedCard';
import { RunButton } from './RunButton';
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

interface LineProps extends Omit<DeskAnswerProps, 'frame' | 'slot' | 'notice'> {
  sql: { open: boolean; id: string; toggle: () => void };
}

/** The one line over the answer: how it is drawn, then the question's other doors. "تشغيل" is there only when a run is needed. */
function Line({ draft, runPrimary, desk, sql }: LineProps) {
  const { builder, preview } = draft;
  const { columns, settings } = desk;
  return (
    // Positioned, or the words kept for screen readers leave the line and widen the page.
    <div className="relative flex flex-wrap items-center gap-x-2 gap-y-1 px-6 py-2 max-phone:px-4">
      <DeskShapes draft={draft} />
      {runPrimary && preview.error === null && <RunButton onRun={draft.run} pending={preview.pending} primary disabled={!builder.runnable} className="max-phone:h-11" />}
      {/* As wide as its words, so beside many shapes it goes to a line of its own whole. */}
      <div className="flex flex-auto items-center gap-0.5 max-phone:grid max-phone:w-full max-phone:auto-cols-fr max-phone:grid-flow-col">
        {columns && (
          <button type="button" aria-haspopup="dialog" onClick={(event) => columns(event.currentTarget)} className={NAMED_ACTION}>
            <Icon name="table" />{t('desk.pick_columns')}
          </button>
        )}
        <SettingsToggle settings={settings} />
        <span className="flex-1 max-phone:hidden" />
        <SqlToggle builder={builder} open={sql.open} id={sql.id} onToggle={sql.toggle} />
        {desk.more}
      </div>
    </div>
  );
}

/** The answer under the question's rows: one line of tools, what the preview has to say, and the drawing. */
export function DeskAnswer({ draft, runPrimary, frame, desk, slot, notice }: DeskAnswerProps) {
  const { form, preview, builder } = draft;
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <TableDisplay key={form.project_id} draft={draft}>{(controls) => (
      <>
        {slot !== null && createPortal(controls, slot)}
        <Line draft={draft} runPrimary={runPrimary} desk={desk} sql={{ open, id, toggle: () => setOpen(!open) }} />
        {/* A question's stage gives the reason of a failure itself; a card on its board has no room for it. */}
        <SqlNotes builder={builder} error={frame === null ? null : preview.error} onRun={draft.run} open={open} id={id} />
        {notice && <div className="px-6 pb-2 max-phone:px-4">{notice}</div>}
        <AnswerArea draft={draft} frame={frame} />
      </>
    )}</TableDisplay>
  );
}
