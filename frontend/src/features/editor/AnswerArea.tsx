import { DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import { numbersShown } from '../dashboards/cardKind';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { AnswerStage } from '../questions/AnswerStage';
import { FramedCard, type PreviewFrame } from './FramedCard';
import { PreviewBody } from './PreviewBody';
import { PreviewDrill } from './PreviewDrill';
import { builderState, dropCondition, waitingReason } from './previewParts';
import type { StandingAnswer } from './standingAnswer';
import { TrialValues } from './TrialValues';
import type { CardDraft } from './useCardDraft';

// It is the foot of what holds its tools, a sheet or a card, so its corners are that one's.
const PLACE = 'rounded-none border-t border-seam';

/** A question's answer, on the stage its own page draws it on. */
function QuestionStage({ draft, answer }: { draft: CardDraft; answer: StandingAnswer }) {
  const { builder, access } = draft;
  const { form, preview, old } = answer;
  const shape = useBoardLayout();
  const state = builderState(draft);
  const held = state !== undefined && state !== 'ready';
  const rows = preview.pending || preview.error !== null || held ? null : preview.result;
  const drawn = rows !== null && rows.rows.length > 0;
  return (
    <PreviewDrill draft={draft} answer={answer}>{(behind) => (
      <AnswerStage last label={draft.name} answer={form} form={behind === null ? form.chart_type : 'table'} drawn={drawn} shape={shape} numbers={behind === null ? numbersShown(form, rows ?? undefined) : 0}
        className={`${PLACE} transition-opacity duration-200 ${drawn && old ? 'opacity-50' : ''}`}>
        {behind}
        <div hidden={behind !== null} className="contents">
          {drawn && form.chart_type === 'table' ? (
            <DataTable result={rows} columns={form.visual_config.table_columns} money={form.visual_config.money} variant="card" footer={false} />
          ) : (
            // The room of a board's largest card, which the stage always has.
            <PreviewBody stage form={{ ...form, title: draft.name, width: 12, height: 3 }} preview={preview} filtered={draft.filtered} onRun={draft.run}
              builder={state} writesSql={access !== 'looks' && !builder.limited} waiting={waitingReason(builder)} onDropCondition={dropCondition(draft)} />
          )}
        </div>
      </AnswerStage>
    )}</PreviewDrill>
  );
}

interface AnswerAreaProps {
  draft: CardDraft;
  answer: StandingAnswer;
  /** Where a card stands on its board; null for a question, which has its page to itself. */
  frame: PreviewFrame | null;
  /** Runs a card's failed preview again, where nothing over the answer does. */
  onRun?: (() => void) | undefined;
}

/** What the question comes to: a question's answer on its page's own stage, or the card in its board's row. */
export function AnswerArea({ draft, answer, frame, onRun }: AnswerAreaProps) {
  return (
    <>
      <TrialValues draft={draft} />
      {frame === null ? <QuestionStage draft={draft} answer={answer} /> : (
        // A joined board runs to both edges of the page, and here to the sheet's.
        <div className="flex flex-col gap-2 px-(--page-x) pb-6 [--page-x:24px] max-phone:[--page-x:16px]">
          <FramedCard draft={draft} answer={answer} frame={frame} onRun={onRun} />
        </div>
      )}
    </>
  );
}

/** The result as it came, whatever the question is drawn as. */
export function RowsStage({ answer: { form, preview, old } }: { answer: StandingAnswer }) {
  const shape = useBoardLayout();
  const rows = preview.result;
  const drawn = rows !== null && rows.rows.length > 0;
  return (
    <AnswerStage last label={t('editor.tab_rows')} answer={form} form="table" drawn={drawn} shape={shape} className={`${PLACE} transition-opacity duration-200 ${drawn && old ? 'opacity-50' : ''}`}>
      {rows === null ? <p className="my-auto text-center text-title text-ink-2 text-pretty max-phone:my-0 max-phone:py-5">{t('editor.rows_not_run')}</p> : (
        <DataTable result={rows} columns={form.visual_config.table_columns} money={form.visual_config.money} variant="card" footer={false} />
      )}
    </AnswerStage>
  );
}
