import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, Schema, Widget } from '../../api/types';
import { Field, Form, inputClass } from '../../components/form';
import { t, type MessageKey } from '../../i18n';
import { AdminPage } from '../admin/AdminPage';
import { useAdminMutation } from '../admin/adminQueries';
import { hasErrors, type FieldErrors } from '../admin/validate';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { useSchema } from '../explorer/schema';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { ChartSettings } from './ChartSettings';
import { PreviewPanel } from './PreviewPanel';
import { SqlEditor } from './SqlEditor';
import { usePreview } from './usePreview';
import { EMPTY_WIDGET, toNewWidget, toWidgetBody, validateWidget, widgetToForm, type WidgetForm } from './widgetInput';

interface WidgetEditorProps {
  dashboard: DashboardView;
  /** null for a new widget. */
  widget: Widget | null;
  projectId: number;
}

export function WidgetEditor({ dashboard, widget, projectId }: WidgetEditorProps) {
  const navigate = useNavigate();
  const [form, setForm] = useState<WidgetForm>(() => (widget === null ? EMPTY_WIDGET : widgetToForm(widget)));
  const [errors, setErrors] = useState<FieldErrors<'title' | 'sql_query'>>({});
  const preview = usePreview(projectId);
  // A failure here (such as catalog_too_large) only costs table completion, so it is not shown.
  const schema = useSchema(projectId);
  const dashboardPath = `/admin/dashboards/${String(dashboard.id)}`;
  const save = useAdminMutation(
    (body: WidgetForm) =>
      widget === null
        ? apiSend<Widget>('POST', '/admin/widgets', toNewWidget(dashboard.id, body, dashboard.widgets))
        : apiSend<Widget>('PUT', `/admin/widgets/${String(widget.id)}`, toWidgetBody(widget, body)),
    // The viewer's cached runs of this widget (widgetRunKey) would show the old SQL's answer.
    [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY, ...(widget === null ? [] : [['widgets', widget.id]])],
  );

  function submit() {
    const found = validateWidget(form);
    setErrors(found);
    if (!hasErrors(found)) {
      save.mutate(form, { onSuccess: () => void navigate(dashboardPath) });
    }
  }

  // A failed preview does not block saving: the admin may know better, but is told what the viewer will see.
  const warning = preview.error !== null && <span className="text-control text-down">{t('widgets.preview_failed_warning')}</span>;
  return (
    <AdminPage title={widget === null ? t('widgets.new_title') : widget.title}>
      <Link to={dashboardPath} className="self-start text-control text-accent-text underline">
        {t('widgets.back_to_dashboard')} {dashboard.title}
      </Link>
      <Form onSubmit={submit} submitLabel={t('widgets.save')} pending={save.isPending} error={save.error} actions={warning}>
        <Field label={t('widgets.name')} error={errors.title}>
          {(props) => (
            <input {...props} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className={inputClass} />
          )}
        </Field>
        <SqlField
          value={form.sql_query}
          filterNames={dashboard.filters.map((filter) => filter.name)}
          schema={schema.data}
          error={errors.sql_query}
          onChange={(sql_query) => setForm((current) => ({ ...current, sql_query }))}
        />
        <ChartSettings
          type={form.chart_type}
          visual={form.visual_config}
          columns={preview.lastGood?.columns ?? null}
          onType={(chart_type) => setForm({ ...form, chart_type })}
          onVisual={(visual_config) => setForm({ ...form, visual_config })}
        />
        <PreviewPanel filters={dashboard.filters} form={form} preview={preview} />
      </Form>
    </AdminPage>
  );
}

interface SqlFieldProps {
  value: string;
  filterNames: readonly string[];
  schema: Schema | undefined;
  error: MessageKey | undefined;
  onChange: (sql: string) => void;
}

/** Like `Field`, but CodeMirror is not an input, so it is named through aria-labelledby. */
function SqlField({ value, filterNames, schema, error, onChange }: SqlFieldProps) {
  const labelId = useId();
  return (
    <div className="flex flex-col gap-1">
      <span id={labelId} className="text-control font-medium">
        {t('widgets.sql')}
      </span>
      <SqlEditor value={value} onChange={onChange} labelId={labelId} filterNames={filterNames} schema={schema} />
      <span className={error === undefined ? 'text-label-small text-muted' : 'text-label-small text-down'}>
        {error === undefined ? t('widgets.sql_hint') : t(error)}
      </span>
      {error === undefined && (
        <code dir="ltr" className="self-end font-mono text-label-small text-muted">
          {t('widgets.sql_example')}
        </code>
      )}
    </div>
  );
}
