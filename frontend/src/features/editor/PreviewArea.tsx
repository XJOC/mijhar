import type { ReactNode } from 'react';

import { DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import { hasPeriod } from '../dashboards/AnalyticCard';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { useResultTools } from '../results/useResultTools';
import { PreviewCard } from './PreviewCard';
import { PreviewDrill } from './PreviewDrill';
import { builderState } from './previewParts';
import { PreviewTabs } from './PreviewTabs';
import { RunButton } from './RunButton';
import { TableDisplay } from './TableDisplay';
import type { CardDraft } from './useCardDraft';

/** Where the previewed card stands: in its board row, or alone for a question. */
export interface PreviewFrame {
  render: (card: ReactNode) => ReactNode;
  /** A size of the frame's own, in place of the card's: a question has none saved. */
  size?: { width: number; height: number };
  /** Without the board's card tools, which a question's page does not have. */
  bare?: boolean;
  /** A number here stands on the brand's colour: a question's always does, a card's when it is its board's first. */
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
      form={{ ...form, ...frame.size, title: draft.name }}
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

interface PreviewAreaProps {
  draft: CardDraft;
  runPrimary: boolean;
  frame: PreviewFrame;
}

/** Under a SQL card's query, two tabs: the card as its frame places it, and the result's rows. */
export function PreviewArea({ draft, runPrimary, frame }: PreviewAreaProps) {
  const { form, preview } = draft;
  // Held here, over what a new run mounts again, so a download outlives the preview it was started from.
  const tools = useResultTools({ result: preview.result, files: preview.files, title: form.title, visual: form.visual_config });
  // A comparison stays on its board: its days are neither copied nor downloaded.
  const comparison = hasPeriod(form, preview.result);
  return (
    <TableDisplay key={form.project_id} draft={draft}>{(controls) => <PreviewTabs
      rowCount={preview.result?.rows.length ?? null}
      card={<FramedCard draft={draft} frame={frame} onRun={draft.run} />}
      runButton={
        <div className="flex flex-wrap items-center gap-2 py-1">
          <span className="hidden max-phone:block">
            <RunButton onRun={draft.run} pending={preview.pending} primary={runPrimary} />
          </span>
          {controls}{!comparison && tools.buttons}
        </div>
      }
      notice={!comparison && tools.notice}
      rows={preview.result === null ? (
        <p className="text-control text-muted">{t('editor.rows_not_run')}</p>
      ) : (
        <DataTable result={preview.result} columns={form.visual_config.table_columns} money={form.visual_config.money} />
      )}
    />}</TableDisplay>
  );
}
