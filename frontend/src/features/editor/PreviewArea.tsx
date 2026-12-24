import type { ReactNode } from 'react';

import { DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { useResultTools } from '../results/useResultTools';
import { PreviewCard, type BuilderCardState } from './PreviewCard';
import { PreviewDrill } from './PreviewDrill';
import { TableDisplay } from './TableDisplay';
import { PreviewTabs } from './PreviewTabs';
import { RunButton } from './RunButton';
import type { CardDraft } from './useCardDraft';

/** Where the previewed card stands: in its board row, or alone for a question. */
export interface PreviewFrame {
  render: (card: ReactNode) => ReactNode;
  /** A size of the frame's own, in place of the card's: a question has none saved. */
  size?: { width: number; height: number };
  /** Without the board's card tools, which a question's page does not have. */
  bare?: boolean;
}

interface PreviewAreaProps {
  draft: CardDraft;
  runPrimary: boolean;
  frame: PreviewFrame;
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

/** The two preview tabs: the card as its frame places it, and the result's rows. */
export function PreviewArea({ draft, runPrimary, frame }: PreviewAreaProps) {
  const { form, preview } = draft;
  const state = builderState(draft);
  const layout = useBoardLayout();
  // Held here, over what a new run mounts again, so a download outlives the preview it was started from.
  const tools = useResultTools({ result: preview.result, files: preview.files, title: form.title, visual: form.visual_config });
  // A comparison stays on its board: its days are neither copied nor downloaded.
  const comparison = form.visual_config.period !== undefined || preview.result?.period !== undefined;
  const card = (
    <PreviewCard
      form={frame.size === undefined ? form : { ...form, ...frame.size }}
      bare={frame.bare === true}
      preview={preview}
      layout={layout}
      filtered={draft.filtered}
      stale={draft.sqlNewerThanRun}
      onRun={draft.run}
      writesSql={draft.access !== 'looks' && !draft.builder.limited}
      {...(state === undefined ? {} : { builder: state, capped: draft.builder.capped })}
    />
  );
  const runButton = (
    <span className={draft.builder.active ? 'hidden' : 'hidden max-phone:block'}>
      <RunButton onRun={draft.run} pending={preview.pending} primary={runPrimary} disabled={draft.builder.active && !draft.builder.runnable} />
    </span>
  );
  return (
    <TableDisplay key={form.project_id} draft={draft}>{(controls) => <PreviewTabs
      rowCount={preview.result?.rows.length ?? null}
      card={<PreviewDrill key={JSON.stringify([form.project_id, form.builder, draft.values])} draft={draft}>{frame.render(card)}</PreviewDrill>}
      runButton={<div className="flex flex-wrap items-center gap-2 py-1">{runButton}{controls}{!comparison && tools.buttons}</div>}
      notice={!comparison && tools.notice}
      rows={
        preview.result === null ? (
          <p className="text-control text-muted">{t('editor.rows_not_run')}</p>
        ) : (
          <DataTable result={preview.result} columns={form.visual_config.table_columns} money={form.visual_config.money} />
        )
      }
    />}</TableDisplay>
  );
}
