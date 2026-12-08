import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, FilterValues, Widget } from '../../api/types';
import { useAdminMutation } from '../admin/adminQueries';
import { cardOf } from '../dashboards/cardKind';
import { resolveOpenTab, TAB_PARAM } from '../dashboards/tabs';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { editorStatus } from './editorStatus';
import { toPreviewBody } from './previewInput';
import { usePreview } from './usePreview';
import { holdSave } from './typeConfig';
import { emptyWidget, setupProblem, toNewWidget, toWidgetBody, validateWidget, widgetToForm, type WidgetForm } from './widgetInput';

/** POST for a new widget, PUT for a saved one. */
function useSaveWidget(dashboard: DashboardView, widget: Widget | null, newCardTab: number | null) {
  return useAdminMutation(
    (body: WidgetForm) =>
      widget === null
        ? apiSend<Widget>('POST', '/admin/widgets', toNewWidget(dashboard.id, body, dashboard.widgets, newCardTab))
        : apiSend<Widget>('PUT', `/admin/widgets/${String(widget.id)}`, toWidgetBody(widget, body)),
    // The viewer's cached runs of this widget (widgetRunKey) would show the old SQL's answer.
    [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY, ...(widget === null ? [] : [['widgets', widget.id]])],
  );
}

/**
 * The card being edited, its trial filter values, its preview, and saving it.
 * `projectId` is the dashboard's project, where a new card starts.
 */
export function useCardDraft(dashboard: DashboardView, widget: Widget | null, projectId: number) {
  const navigate = useNavigate();
  // A new card goes into the tab the editor was opened from; a saved card keeps its own.
  const openTab = resolveOpenTab(dashboard.tabs, useSearchParams()[0].get(TAB_PARAM)).tab;
  const [saved] = useState<WidgetForm>(() => {
    const card = widget === null ? null : cardOf(widget);
    return card?.kind === 'query' ? widgetToForm(card.widget) : emptyWidget(projectId);
  });
  const [form, setForm] = useState<WidgetForm>(saved);
  const [values, setValues] = useState<FilterValues>({});
  const preview = usePreview();
  const save = useSaveWidget(dashboard, widget, openTab?.id ?? null);
  // Back to the tab the card is on, or the tab the new card was added to.
  const tabId = widget === null ? (openTab?.id ?? null) : widget.tab_id;
  const backTo = `/admin/dashboards/${String(dashboard.id)}${tabId === null ? '' : `?${TAB_PARAM}=${String(tabId)}`}`;
  const sqlNewerThanRun = preview.ranSql !== null && preview.ranSql !== form.sql_query;
  const invalid = validateWidget(form);
  const status = holdSave(
    editorStatus({
      // Both come from the same constructors, so their keys are in the same order.
      dirty: JSON.stringify(form) !== JSON.stringify(saved),
      sqlNewerThanRun,
      ran: preview.ranSql !== null,
      lastRunFailed: preview.error !== null,
      titleBlank: invalid.title !== undefined,
      sqlBlank: invalid.sql_query !== undefined,
    }),
    setupProblem(form),
  );
  const runOn = (project: number) => preview.run(project, toPreviewBody(form.sql_query, dashboard.filters, values));
  const run = () => runOn(form.project_id);

  // A saved card opens showing itself in its row, as the board would run it
  // with no filter values. Once: the ref keeps a second mount in development
  // from running it again.
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current && widget !== null && saved.sql_query.trim() !== '') {
      opened.current = true;
      preview.run(saved.project_id, toPreviewBody(saved.sql_query, dashboard.filters, {}));
    }
  }, [widget, saved, dashboard.filters, preview]);

  return {
    form,
    setForm,
    status,
    /** The shown result is older than the SQL, so the preview says so and dims. */
    sqlNewerThanRun,
    values,
    setValues,
    /** Some trial filter value is set. */
    filtered: Object.values(values).some((list) => list.some((value) => value.trim() !== '')),
    preview,
    run,
    /**
     * Another project: the shown result came from the old one, so the
     * preview runs again at once when there is SQL to run.
     */
    setProject: (project: number) => {
      setForm((current) => ({ ...current, project_id: project }));
      if (form.sql_query.trim() !== '') {
        runOn(project);
      }
    },
    save,
    backTo,
    submit: () => {
      if (!status.saveDisabled) {
        save.mutate(form, { onSuccess: () => void navigate(backTo) });
      }
    },
  };
}

export type CardDraft = ReturnType<typeof useCardDraft>;
