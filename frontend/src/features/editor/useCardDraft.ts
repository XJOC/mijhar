import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, FilterValues, Widget } from '../../api/types';
import { useAdminMutation } from '../admin/adminQueries';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { editorStatus } from './editorStatus';
import { toPreviewBody } from './previewInput';
import { usePreview } from './usePreview';
import { holdSave } from './typeConfig';
import { emptyWidget, setupProblem, toNewWidget, toWidgetBody, validateWidget, widgetToForm, type WidgetForm } from './widgetInput';

/** POST for a new widget, PUT for a saved one. */
function useSaveWidget(dashboard: DashboardView, widget: Widget | null) {
  return useAdminMutation(
    (body: WidgetForm) =>
      widget === null
        ? apiSend<Widget>('POST', '/admin/widgets', toNewWidget(dashboard.id, body, dashboard.widgets))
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
  const [saved] = useState<WidgetForm>(() => (widget === null ? emptyWidget(projectId) : widgetToForm(widget)));
  const [form, setForm] = useState<WidgetForm>(saved);
  const [values, setValues] = useState<FilterValues>({});
  const preview = usePreview();
  const save = useSaveWidget(dashboard, widget);
  const backTo = `/admin/dashboards/${String(dashboard.id)}`;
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
