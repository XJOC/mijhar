import { useState } from 'react';

import type { Me } from '../../../api/types';
import { t } from '../../../i18n';
import { usePeekDashboard } from '../../dashboards/useDashboard';
import { todayIn } from '../../mail/relativeDates';
import { useNow } from '../../public/useNow';
import { RecipientsGroup } from '../alerts/RecipientsGroup';
import { EditorBar, EditorHeader, EditorTabs, type EditorTab } from '../EditorHeader';
import { CardsGroup } from './CardsGroup';
import { GoneFiltersNotice } from './GoneFiltersNotice';
import { bodyOf, canPreview, goneFilters, nameOf, queryCards, saveProblem } from './reportDraft';
import { ReportFiltersGroup } from './ReportFiltersGroup';
import { ReportGroup } from './ReportGroup';
import { REPORTS_PATH, reportPath } from './reportPaths';
import { ReportPreviewColumn } from './ReportPreviewColumn';
import { TimingGroup } from './TimingGroup';
import type { EditorReady } from './useReportEditorData';
import { draftSentence, editorTitle, nextSendOf, reachOf, useReportDraft } from './useReportDraft';
import { useReportPreview } from './useReportPreview';
import { useReportSave } from './useReportSave';

/**
 * The report editor: a workbench of settings beside the email as it will arrive. Every change re-fits the
 * sentence under the title at once; the preview follows after what it is made of has held still for 800 ms.
 */
export function ReportEditor({ editingId, initial, fixedDashboard, saved, places, users, offset, me }: EditorReady & { me: Me }) {
  const now = new Date(useNow());
  const [tab, setTab] = useState<EditorTab>('settings');
  const { draft, patch, chooseDashboard } = useReportDraft(initial);
  // Its own dashboard and no other.
  const dashboard = usePeekDashboard(draft.dashboardId ?? 0, draft.dashboardId !== null);
  const view = draft.dashboardId === null ? undefined : dashboard.data;
  const body = view === undefined ? null : bodyOf(draft, view);
  const runnable = canPreview(draft, view);
  const preview = useReportPreview(runnable ? body : null);
  const problem = saveProblem(draft, view);
  const gone = view === undefined ? [] : goneFilters(view, draft.filters);
  const saving = useReportSave({ editingId, body, problem, email: me.email, offset });
  const header = {
    note: saving.note,
    cancelTo: editingId === null ? REPORTS_PATH : reportPath(editingId),
    canSave: problem === null,
    saving: saving.saving,
    saveLabel: t('report.save'),
    onSave: saving.save,
  };

  return (
    <div className="flex min-h-full flex-col">
      <EditorHeader {...header} list={{ label: t('admin.reports'), to: REPORTS_PATH }} title={editorTitle(saved, draft, view)} sentence={draftSentence(draft, view, saved)} />
      <EditorTabs label={t('admin.reports')} tab={tab} onTab={setTab} />
      <div className="grid flex-1 grid-cols-[25rem_minmax(0,1fr)] max-sheet:grid-cols-[21.25rem_minmax(0,1fr)] max-phone:block">
        <form onSubmit={(event) => event.preventDefault()} className={`border-e border-seam bg-panel ${tab === 'settings' ? '' : 'max-phone:hidden'}`}>
          {gone.length > 0 && <GoneFiltersNotice names={gone} />}
          <ReportGroup places={places} dashboardId={draft.dashboardId} fixed={fixedDashboard} name={nameOf(draft, view)} onDashboard={chooseDashboard} onName={(name) => patch({ name })} />
          <TimingGroup draft={draft} now={now} offset={offset} onChange={patch} />
          <RecipientsGroup users={users} me={me} reach={reachOf(draft, view, places)} selected={draft.recipients} hint={t('report.hint_recipients')} onChange={(recipients) => patch({ recipients })} />
          <ReportFiltersGroup filters={view?.filters ?? []} values={draft.filters} today={todayIn(offset, now)} nextSend={nextSendOf(draft, now, offset)} onChange={(filters) => patch({ filters })} />
          {view !== undefined && <CardsGroup cards={queryCards(view)} hidden={draft.hidden} onChange={(hidden) => patch({ hidden })} />}
        </form>
        <ReportPreviewColumn
          hidden={tab !== 'preview'}
          dashboard={dashboard}
          chosen={draft.dashboardId !== null}
          preview={preview.query}
          idle={preview.idle}
          updating={preview.waiting || preview.query.isFetching}
          onTest={saving.sendTest}
          testing={saving.testing}
        />
      </div>
      <EditorBar {...header} />
    </div>
  );
}
