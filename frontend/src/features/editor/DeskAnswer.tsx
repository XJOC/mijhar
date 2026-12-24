import { useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { DataTable } from '../../components/DataTable';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { DeskControls } from '../builder/DeskLayout';
import { NAMED_ACTION } from '../dashboards/cardTools';
import { formatNumber } from '../dashboards/charts/format';
import { headerPeriod } from '../dashboards/headerPeriod';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { AnswerStage } from '../questions/AnswerStage';
import { SqlNotes, SqlToggle } from './BuilderQueryPanel';
import { DeskShapes } from './DeskShapes';
import { FramedCard, type PreviewFrame } from './PreviewArea';
import { PreviewBody } from './PreviewBody';
import { PreviewDrill } from './PreviewDrill';
import { builderState, dropCondition } from './previewParts';
import { RunButton } from './RunButton';
import { TableDisplay } from './TableDisplay';
import type { CardDraft } from './useCardDraft';

interface DeskAnswerProps {
  draft: CardDraft;
  runPrimary: boolean;
  frame: PreviewFrame;
  desk: DeskControls;
  /** Where the table's own settings are drawn; null while the display settings are shut. */
  slot: HTMLElement | null;
  /** How a copy or a download from "المزيد" went. */
  notice: ReactNode;
}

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
      {draft.sqlNewerThanRun && <span className="text-warn">{t('editor.before_edit')}</span>}
    </p>
  );
}

/** A question's answer, on the stage its own page draws it on. */
function QuestionStage({ draft }: { draft: CardDraft }) {
  const { form, preview, builder } = draft;
  const shape = useBoardLayout();
  const state = builderState(draft);
  const rows = preview.pending || preview.error !== null || state !== 'ready' ? null : preview.result;
  const drawn = rows !== null && rows.rows.length > 0;
  const place = shape === 'spaced' ? 'mx-6 mb-6 max-phone:mx-4 max-phone:mb-4' : 'border-t border-seam';
  return (
    <AnswerStage last label={draft.name} answer={form} form={form.chart_type} drawn={drawn} shape={shape}
      className={`${place} ${drawn && draft.sqlNewerThanRun ? 'opacity-50' : ''}`}>
      <PreviewDrill key={JSON.stringify([form.project_id, form.builder, draft.values])} draft={draft}>
        {drawn && form.chart_type === 'table' ? (
          <DataTable result={rows} columns={form.visual_config.table_columns} money={form.visual_config.money} variant="card" footer={false} />
        ) : (
          // The room of a board's largest card, which the stage always has.
          <PreviewBody stage form={{ ...form, title: draft.name, width: 12, height: 3 }} preview={preview} filtered={draft.filtered} onRun={draft.run}
            builder={state} writesSql={!builder.limited} onDropCondition={dropCondition(draft)} />
        )}
      </PreviewDrill>
    </AnswerStage>
  );
}

interface LineProps extends Omit<DeskAnswerProps, 'frame' | 'slot' | 'notice'> {
  sql: { open: boolean; id: string; toggle: () => void };
}

const OPENED = 'aria-expanded:bg-nav-on aria-expanded:text-ink';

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
        <button type="button" data-settings aria-expanded={settings.open} onClick={settings.toggle} className={`${NAMED_ACTION} ${OPENED}`}>
          <Icon name="settings" />
          <span className="max-phone:hidden">{t('desk.options')}</span>
          <span className="phone:hidden">{t('desk.options_short')}</span>
        </button>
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
  const question = frame.bare === true;
  return (
    <TableDisplay key={form.project_id} draft={draft}>{(controls) => (
      <>
        {slot !== null && createPortal(controls, slot)}
        <Line draft={draft} runPrimary={runPrimary} desk={desk} sql={{ open, id, toggle: () => setOpen(!open) }} />
        {/* A question's stage gives the reason of a failure itself; a card on its board has no room for it. */}
        <SqlNotes builder={builder} error={question ? null : preview.error} onRun={draft.run} open={open} id={id} />
        {notice && <div className="px-6 pb-2 max-phone:px-4">{notice}</div>}
        {question ? <><Facts draft={draft} /><QuestionStage draft={draft} /></> : <div className="flex flex-col gap-2 px-6 pb-6 max-phone:px-4"><FramedCard draft={draft} frame={frame} /></div>}
      </>
    )}</TableDisplay>
  );
}
