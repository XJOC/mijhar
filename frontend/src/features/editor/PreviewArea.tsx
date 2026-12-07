import type { DashboardView } from '../../api/types';
import { DataTable } from '../../components/DataTable';
import { t } from '../../i18n';
import { PreviewBoard } from './PreviewBoard';
import { PreviewCard } from './PreviewCard';
import { PreviewTabs } from './PreviewTabs';
import { RunButton } from './RunButton';
import type { CardDraft } from './useCardDraft';

interface PreviewAreaProps {
  dashboard: DashboardView;
  /** null for a new card. */
  widgetId: number | null;
  draft: CardDraft;
  runPrimary: boolean;
}

/** The two preview tabs: the card in its board row, and the result's rows. */
export function PreviewArea({ dashboard, widgetId, draft, runPrimary }: PreviewAreaProps) {
  const { form, preview } = draft;
  const card = (
    <PreviewCard
      form={form}
      preview={preview}
      layout={dashboard.layout}
      filtered={draft.filtered}
      stale={draft.sqlNewerThanRun}
      onRun={draft.run}
    />
  );
  const runButton = (
    <span className="hidden max-phone:block">
      <RunButton onRun={draft.run} pending={preview.pending} primary={runPrimary} />
    </span>
  );
  return (
    <PreviewTabs
      rowCount={preview.result?.rows.length ?? null}
      card={<PreviewBoard dashboard={dashboard} widgetId={widgetId} form={form} card={card} runButton={runButton} />}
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
