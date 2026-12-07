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
import { EMPTY_WIDGET, toNewWidget, toWidgetBody, validateWidget, widgetToForm, type WidgetForm } from './widgetInput';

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

/** The card being edited, its trial filter values, its preview, and saving it. */
export function useCardDraft(dashboard: DashboardView, widget: Widget | null, projectId: number) {
  const navigate = useNavigate();
  const [saved] = useState<WidgetForm>(() => (widget === null ? EMPTY_WIDGET : widgetToForm(widget)));
  const [form, setForm] = useState<WidgetForm>(saved);
  const [values, setValues] = useState<FilterValues>({});
  const preview = usePreview(projectId);
  const save = useSaveWidget(dashboard, widget);
  const backTo = `/admin/dashboards/${String(dashboard.id)}`;
  const sqlNewerThanRun = preview.ranSql !== null && preview.ranSql !== form.sql_query;
  const invalid = validateWidget(form);
  const status = editorStatus({
    // Both come from the same constructors, so their keys are in the same order.
    dirty: JSON.stringify(form) !== JSON.stringify(saved),
    sqlNewerThanRun,
    ran: preview.ranSql !== null,
    lastRunFailed: preview.error !== null,
    titleBlank: invalid.title !== undefined,
    sqlBlank: invalid.sql_query !== undefined,
  });
  const run = () => preview.run(toPreviewBody(form.sql_query, dashboard.filters, values));

  // A saved card opens showing itself in its row, as the board would run it
  // with no filter values. Once: the ref keeps a second mount in development
  // from running it again.
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current && widget !== null && saved.sql_query.trim() !== '') {
      opened.current = true;
      preview.run(toPreviewBody(saved.sql_query, dashboard.filters, {}));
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
