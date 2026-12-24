import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import { removeCondition } from '../builder/defOps';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { useResultTools } from '../results/useResultTools';
import { PreviewCard, type BuilderCardState } from './PreviewCard';
import { PreviewDrill } from './PreviewDrill';
import { TableDisplay } from './TableDisplay';
import { PreviewTabs } from './PreviewTabs';
import { RunButton } from './RunButton';
import { RunFailure } from './RunFailure';
import type { CardDraft } from './useCardDraft';

/** Where the previewed card stands: in its board row, or alone for a question. */
export interface PreviewFrame {
  render: (card: ReactNode, fill: boolean) => ReactNode;
  /** A size of the frame's own, in place of the card's: a question has none saved. */
  size?: { width: number; height: number };
  /** Without the board's card tools, which a question's page does not have. */
  bare?: boolean;
  /** A number here stands on the brand's colour: a question's always does, a card's when it is its board's first. */
  leads: boolean;
}

/** What the desk puts in the answer's one line, and around it. */
export interface DeskHead {
  /** After the tabs: the shapes. */
  lead: ReactNode;
  /** Before "نسخ" and "تنزيل". */
  end: ReactNode;
  more: ReactNode;
  below: ReactNode;
  /** Where the table's display controls are drawn; null while the settings are shut. */
  controlsSlot: HTMLElement | null;
}

interface PreviewAreaProps {
  draft: CardDraft;
  runPrimary: boolean;
  frame: PreviewFrame;
  /** Set on the builder's desk. */
  desk?: DeskHead;
}

function builderState(draft: CardDraft): BuilderCardState | undefined {
  const { builder } = draft;
  if (!builder.active) {
    return undefined;
  }
  if (builder.def?.table === '') {
    return 'no_table';
  }
  if (builder.schema.isPending) {
    return 'loading';
  }
  return builder.broken ? 'broken' : 'ready';
}

/** "أزل آخر شرط", offered with an empty answer to whoever may change the question. */
function dropCondition(draft: CardDraft): (() => void) | undefined {
  const { builder, access } = draft;
  const def = builder.def;
  if (access === 'looks' || !def || def.conditions.length === 0) return undefined;
  return () => builder.setDef(removeCondition(def, def.conditions.length - 1));
}

/** The two preview tabs: the card as its frame places it, and the result's rows. */
export function PreviewArea({ draft, runPrimary, frame, desk }: PreviewAreaProps) {
  const { form, preview } = draft;
  const state = builderState(draft);
  // On the desk a question's card is the stage itself.
  const fill = desk !== undefined && frame.bare === true;
  const layout = useBoardLayout();
  // Held here, over what a new run mounts again, so a download outlives the preview it was started from.
  const tools = useResultTools({ result: preview.result, files: preview.files, title: form.title });
  const card = (
    <PreviewCard
      form={frame.size === undefined ? form : { ...form, ...frame.size }}
      preview={preview}
      layout={layout}
      lead={frame.leads && form.chart_type === 'kpi'}
      filtered={draft.filtered}
      stale={draft.sqlNewerThanRun}
      onRun={draft.run}
      writesSql={draft.access !== 'looks' && !draft.builder.limited}
      stage={fill}
      onDropCondition={fill ? dropCondition(draft) : undefined}
      {...(state === undefined ? {} : { builder: state, capped: draft.builder.capped })}
    />
  );
  // The desk has its own "تشغيل".
  const runButton = desk === undefined && (
    <span className="hidden max-phone:block">
      <RunButton onRun={draft.run} pending={preview.pending} primary={runPrimary} />
    </span>
  );
  return (
    <TableDisplay key={form.project_id} draft={draft}>{(controls) => <PreviewTabs
      fill={desk !== undefined}
      lead={desk?.lead}
      below={desk?.below}
      rowCount={preview.result?.rows.length ?? null}
      card={<PreviewDrill key={JSON.stringify([form.project_id, form.builder, draft.values])} draft={draft}>{frame.render(card, fill)}</PreviewDrill>}
      runButton={desk === undefined
        ? <div className="flex flex-wrap items-center gap-2 py-1">{runButton}{controls}{tools.buttons}</div>
        : <div className="ms-auto flex items-center gap-1 py-1 max-phone:w-full max-phone:flex-wrap max-phone:justify-between [&>div]:flex-nowrap">
          {desk.controlsSlot !== null && createPortal(controls, desk.controlsSlot)}
          {desk.end}{tools.buttons}
          {desk.more}
        </div>}
      notice={tools.notice}
      rows={
        fill && preview.error !== null ? (
          <RunFailure error={preview.error} onRerun={draft.run} />
        ) : preview.result === null ? (
          <p className="text-control text-muted">{t('editor.rows_not_run')}</p>
        ) : (
          <DataTable result={preview.result} columns={form.visual_config.table_columns} money={form.visual_config.money} />
        )
      }
    />}</TableDisplay>
  );
}
