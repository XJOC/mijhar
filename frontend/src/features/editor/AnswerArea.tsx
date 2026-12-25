import { DataTable } from '../../components/DataTable';
import type { Layout } from '../../api/types';
import { t } from '../../i18n';
import { numbersShown } from '../dashboards/cardKind';
import { formatNumber } from '../dashboards/charts/format';
import { headerPeriod } from '../dashboards/headerPeriod';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { AnswerStage } from '../questions/AnswerStage';
import { FramedCard, type PreviewFrame } from './FramedCard';
import { PreviewBody } from './PreviewBody';
import { PreviewDrill } from './PreviewDrill';
import { builderState, drawable, dropCondition } from './previewParts';
import { TrialValues } from './TrialValues';
import type { CardDraft } from './useCardDraft';

// Joined, the answer is the foot of the page's sheet; spaced, it is a card on the ground.
const PLACE: Record<Layout, string> = { seamed: 'border-t border-seam', spaced: 'mx-6 mb-6 max-phone:mx-4 max-phone:mb-4' };

/** How many rows the table holds, about; null when the question does not show them just as they are. */
function wholeTable({ builder }: CardDraft): number | null {
  const { def, schema } = builder;
  if (def === null || def.source || def.joins.length + def.conditions.length > 0 || def.limit !== null) return null;
  return schema.data?.tables.find((table) => table.name === def.table)?.approx_rows ?? null;
}

/** What the drawing itself does not say: its period, that it is cut, or that the question has moved on since. */
function Facts({ draft }: { draft: CardDraft }) {
  const { form, preview, builder } = draft;
  const result = preview.pending || preview.error !== null || builder.broken ? null : preview.result;
  if (result === null) return null;
  const period = headerPeriod(form.chart_type, form.visual_config, result);
  const rows = wholeTable(draft);
  const first = rows === null || rows <= result.rows.length ? t('builder.first_rows') : t('builder.first_rows_of').replace('{total}', formatNumber(rows));
  return (
    <p className="flex flex-wrap items-center gap-x-4 px-6 pb-1.5 text-label text-muted empty:hidden max-phone:px-4">
      {period !== null && <span>{period}</span>}
      {/* The preview's cap; a table shorter than it is shown whole. */}
      {builder.capped && result.rows.length >= 100 && <span>{first}</span>}
      {result.truncated && <span className="text-warn">{t('widget.truncated')}</span>}
      {/* A SQL question says it beside its run. */}
      {builder.active && draft.sqlNewerThanRun && <span className="text-warn">{t('editor.before_edit')}</span>}
    </p>
  );
}

/** A question's answer, on the stage its own page draws it on. */
function QuestionStage({ draft }: { draft: CardDraft }) {
  const { preview, builder, access } = draft;
  const form = drawable(draft);
  const shape = useBoardLayout();
  const state = builderState(draft);
  const held = state !== undefined && state !== 'ready';
  const rows = preview.pending || preview.error !== null || held ? null : preview.result;
  const drawn = rows !== null && rows.rows.length > 0;
  return (
    <AnswerStage last label={draft.name} answer={form} form={form.chart_type} drawn={drawn} shape={shape} numbers={numbersShown(form, rows ?? undefined)}
      className={`${PLACE[shape]} ${drawn && draft.sqlNewerThanRun ? 'opacity-50' : ''}`}>
      <PreviewDrill key={JSON.stringify([form.project_id, form.builder, draft.values])} draft={draft}>
        {drawn && form.chart_type === 'table' ? (
          <DataTable result={rows} columns={form.visual_config.table_columns} money={form.visual_config.money} variant="card" footer={false} />
        ) : (
          // The room of a board's largest card, which the stage always has.
          <PreviewBody stage form={{ ...form, title: draft.name, width: 12, height: 3 }} preview={preview} filtered={draft.filtered} onRun={draft.run}
            builder={state} writesSql={access !== 'looks' && !builder.limited} onDropCondition={dropCondition(draft)} />
        )}
      </PreviewDrill>
    </AnswerStage>
  );
}

interface AnswerAreaProps {
  draft: CardDraft;
  /** Where a card stands on its board; null for a question, which has its page to itself. */
  frame: PreviewFrame | null;
  /** Runs a card's failed preview again, where nothing over the answer does. */
  onRun?: (() => void) | undefined;
}

/** What the question comes to: a question's answer on its page's own stage, or the card in its board's row. */
export function AnswerArea({ draft, frame, onRun }: AnswerAreaProps) {
  return (
    <>
      <TrialValues draft={draft} />
      {frame === null ? <><Facts draft={draft} /><QuestionStage draft={draft} /></> : (
        // A joined board runs to both edges of the page, and here to the sheet's.
        <div className="flex flex-col gap-2 px-(--page-x) pb-6 [--page-x:24px] max-phone:[--page-x:16px]">
          <FramedCard draft={draft} frame={frame} onRun={onRun} />
        </div>
      )}
    </>
  );
}

/** The result as it came, whatever the question is drawn as. */
export function RowsStage({ draft }: { draft: CardDraft }) {
  const { form, preview } = draft;
  const shape = useBoardLayout();
  const rows = preview.result;
  const drawn = rows !== null && rows.rows.length > 0;
  return (
    <AnswerStage last label={t('editor.tab_rows')} answer={form} form="table" drawn={drawn} shape={shape} className={PLACE[shape]}>
      {rows === null ? <p className="text-title text-ink-2 text-pretty">{t('editor.rows_not_run')}</p> : (
        <DataTable result={rows} columns={form.visual_config.table_columns} money={form.visual_config.money} variant="card" footer={false} />
      )}
    </AnswerStage>
  );
}
