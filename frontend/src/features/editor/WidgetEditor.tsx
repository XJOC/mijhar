import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, Widget } from '../../api/types';
import { DataTable } from '../../components/DataTable';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { hasErrors } from '../admin/validate';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { useSchema } from '../explorer/schema';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { EditorHeader } from './EditorHeader';
import { PreviewResult } from './PreviewResult';
import { PreviewTabs } from './PreviewTabs';
import { toPreviewBody, type ValueTexts } from './previewInput';
import { QueryPanel } from './QueryPanel';
import { SettingsColumn } from './SettingsColumn';
import { usePreview, type Preview } from './usePreview';
import { EMPTY_WIDGET, toNewWidget, toWidgetBody, validateWidget, widgetToForm, type WidgetForm } from './widgetInput';

interface WidgetEditorProps {
  dashboard: DashboardView;
  /** null for a new widget. */
  widget: Widget | null;
  projectId: number;
}

function CardPane({ preview, form }: { preview: Preview; form: WidgetForm }) {
  if (preview.pending) {
    return <Skeleton lines={4} />;
  }
  if (preview.result === null) {
    return <p className="text-control text-muted">{t('preview.not_run')}</p>;
  }
  return <PreviewResult result={preview.result} form={form} />;
}

function RowsPane({ preview, money }: { preview: Preview; money: readonly string[] }) {
  if (preview.result === null) {
    return <p className="text-control text-muted">{t('editor.rows_not_run')}</p>;
  }
  return <DataTable result={preview.result} money={money} />;
}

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

interface WorkbenchProps {
  onSubmit: () => void;
  header: ReactNode;
  settings: ReactNode;
  /** The SQL, then the preview tabs. */
  children: ReactNode;
}

/**
 * The workbench (DESIGN.md, Card editor): settings stand still at inline-start
 * while the SQL and the card share the main area. On phones it is one
 * document, and each part sets its own place in it with `order`.
 */
function Workbench({ onSubmit, header, settings, children }: WorkbenchProps) {
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="grid h-full grid-rows-[auto_minmax(0,1fr)] max-phone:block max-phone:h-auto max-phone:pb-16"
    >
      {header}
      <div className="grid min-h-0 grid-cols-[320px_minmax(0,1fr)] max-sheet:grid-cols-[280px_minmax(0,1fr)] max-phone:flex max-phone:flex-col">
        {settings}
        <div className="flex min-h-0 min-w-0 flex-col overflow-auto max-phone:contents">{children}</div>
      </div>
    </form>
  );
}

export function WidgetEditor({ dashboard, widget, projectId }: WidgetEditorProps) {
  const navigate = useNavigate();
  const [form, setForm] = useState<WidgetForm>(() => (widget === null ? EMPTY_WIDGET : widgetToForm(widget)));
  const [values, setValues] = useState<ValueTexts>({});
  const preview = usePreview(projectId);
  // A failure here (such as catalog_too_large) only costs table completion, so it is not shown.
  const schema = useSchema(projectId);
  const save = useSaveWidget(dashboard, widget);
  const dashboardPath = `/admin/dashboards/${String(dashboard.id)}`;
  const blank = hasErrors(validateWidget(form));
  const run = () => preview.run(toPreviewBody(form.sql_query, dashboard.filters, values));

  function submit() {
    if (!blank) {
      save.mutate(form, { onSuccess: () => void navigate(dashboardPath) });
    }
  }

  const header = (
    <EditorHeader
      dashboardId={dashboard.id}
      dashboardTitle={dashboard.title}
      backTo={dashboardPath}
      title={form.title}
      onTitle={(title) => setForm({ ...form, title })}
      // A failed preview does not block saving: the admin may know better, but is told what the viewer will see.
      note={preview.error === null ? '' : t('widgets.preview_failed_warning')}
      noteWarn={preview.error !== null}
      savePrimary
      saveDisabled={blank}
      saving={save.isPending}
      saveError={save.error}
    />
  );
  const settings = (
    <SettingsColumn
      form={form}
      onForm={setForm}
      result={preview.lastGood?.result ?? null}
      filters={dashboard.filters}
      values={values}
      onValues={setValues}
      onRun={run}
    />
  );
  return (
    <Workbench onSubmit={submit} header={header} settings={settings}>
      <QueryPanel
        sql={form.sql_query}
        onSql={(sql_query) => setForm((current) => ({ ...current, sql_query }))}
        filterNames={dashboard.filters.map((filter) => filter.name)}
        schema={schema.data}
        preview={preview}
        onRun={run}
        runPrimary={false}
      />
      <PreviewTabs
        rowCount={preview.result?.rows.length ?? null}
        card={<CardPane preview={preview} form={form} />}
        rows={<RowsPane preview={preview} money={form.visual_config.money} />}
      />
    </Workbench>
  );
}
