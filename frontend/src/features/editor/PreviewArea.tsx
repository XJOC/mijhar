import type { DashboardView } from '../../api/types';
import { DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { PreviewBoard } from './PreviewBoard';
import { PreviewCard, type BuilderCardState } from './PreviewCard';
import { PreviewTabs } from './PreviewTabs';
import { RunButton } from './RunButton';
import type { CardDraft } from './useCardDraft';

interface PreviewAreaProps {
  dashboard: DashboardView;
  /** null for a new card. */
  widgetId: number | null;
  draft: CardDraft;
  runPrimary: boolean;
  /** A card opened from the table explorer has no dashboard until one is picked. */
  needsDashboard?: boolean;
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

/** The two preview tabs: the card in its board row, and the result's rows. */
export function PreviewArea({ dashboard, widgetId, draft, runPrimary, needsDashboard = false }: PreviewAreaProps) {
  const { form, preview } = draft;
  const state = builderState(draft);
  const layout = useBoardLayout();
  const card = (
    <PreviewCard
      form={form}
      preview={preview}
      layout={layout}
      filtered={draft.filtered}
      stale={draft.sqlNewerThanRun}
      onRun={draft.run}
      writesSql={draft.access !== 'looks'}
      {...(state === undefined ? {} : { builder: state, capped: draft.builder.capped })}
    />
  );
  const runButton = (
    <span className="hidden max-phone:block">
      <RunButton onRun={draft.run} pending={preview.pending} primary={runPrimary} disabled={draft.builder.active && !draft.builder.runnable} />
    </span>
  );
  return (
    <PreviewTabs
      rowCount={preview.result?.rows.length ?? null}
      card={<PreviewBoard dashboard={dashboard} widgetId={widgetId} form={form} card={card} runButton={runButton} needsDashboard={needsDashboard} />}
      rows={
        preview.result === null ? (
          <p className="text-control text-muted">{t('editor.rows_not_run')}</p>
        ) : (
          <DataTable result={preview.result} money={form.visual_config.money} />
        )
      }
    />
  );
}
