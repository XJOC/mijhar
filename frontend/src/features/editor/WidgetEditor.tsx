import type { ReactNode } from 'react';

import type { DashboardView, Widget } from '../../api/types';
import { t } from '../../i18n';
import { useSchema } from '../explorer/schema';
import { EditorHeader } from './EditorHeader';
import { PreviewArea } from './PreviewArea';
import { QueryPanel } from './QueryPanel';
import { SettingsColumn } from './SettingsColumn';
import { useCardDraft } from './useCardDraft';

interface WidgetEditorProps {
  dashboard: DashboardView;
  /** null for a new widget. */
  widget: Widget | null;
  projectId: number;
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
  const draft = useCardDraft(dashboard, widget, projectId);
  const { form, setForm, preview } = draft;
  // A failure here (such as catalog_too_large) only costs table completion, so it is not shown.
  const schema = useSchema(projectId);

  const header = (
    <EditorHeader
      dashboardId={dashboard.id}
      dashboardTitle={dashboard.title}
      backTo={draft.backTo}
      title={form.title}
      onTitle={(title) => setForm({ ...form, title })}
      note={t(draft.status.note)}
      noteWarn={draft.status.noteWarn}
      savePrimary={draft.status.primary === 'save'}
      saveDisabled={draft.status.saveDisabled}
      saving={draft.save.isPending}
      saveError={draft.save.error}
    />
  );
  const settings = (
    <SettingsColumn
      form={form}
      onForm={setForm}
      isNew={widget === null}
      result={preview.lastGood?.result ?? null}
      filters={dashboard.filters}
      values={draft.values}
      onValues={draft.setValues}
      onRun={draft.run}
    />
  );
  return (
    <Workbench onSubmit={draft.submit} header={header} settings={settings}>
      <QueryPanel
        sql={form.sql_query}
        onSql={(sql_query) => setForm((current) => ({ ...current, sql_query }))}
        filterNames={dashboard.filters.map((filter) => filter.name)}
        schema={schema.data}
        preview={preview}
        onRun={draft.run}
        runPrimary={draft.status.primary === 'run'}
        sqlNewerThanRun={draft.sqlNewerThanRun}
      />
      <PreviewArea dashboard={dashboard} widgetId={widget?.id ?? null} draft={draft} runPrimary={draft.status.primary === 'run'} />
    </Workbench>
  );
}
