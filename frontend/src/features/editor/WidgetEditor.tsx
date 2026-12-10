import { useState, type ReactNode } from 'react';

import type { DashboardView, Schema, Widget, WorkspaceDatabase } from '../../api/types';
import type { Crumb } from '../../components/Breadcrumbs';
import { t } from '../../i18n';
import { LinkProvider } from '../builder/BuilderContext';
import { useSchema } from '../explorer/schema';
import { BuilderQueryPanel } from './BuilderQueryPanel';
import { DeleteCardGroup } from './DeleteCardGroup';
import { EditorHeader } from './EditorHeader';
import { PreviewArea } from './PreviewArea';
import { QueryPanel } from './QueryPanel';
import { LooksRunBar, QuestionRunBar } from './RunBar';
import { SourceTabs } from './SourceTabs';
import { SettingsColumn } from './SettingsColumn';
import type { CardAccess } from './useBuilderCard';
import { useCardDraft, type CardDraft, type CardEntry } from './useCardDraft';

interface WidgetEditorProps {
  dashboard: DashboardView;
  /** null for a new widget. */
  widget: Widget | null;
  /** The database a new card starts on. */
  databaseId: number;
  /** The databases the card may be put on: every one for an admin, else those the person browses. */
  databases: readonly WorkspaceDatabase[];
  /** What the person may write of the card; the server holds them to it. */
  access: CardAccess;
  /** Why only the card's looks are theirs, when they are. */
  looksReason?: string | undefined;
  /** How a new card starts: in the question builder, from which table, and whether it still needs a dashboard. */
  entry: CardEntry;
  /** For a card opened from the table explorer: where it came from, where cancel goes, and the dashboard select. */
  chrome?: { crumbs: Crumb[]; cancelTo: string; dashboardPick: ReactNode };
}

type CardQueryParts = CardQueryProps & Pick<WidgetEditorProps, 'looksReason'>;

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

interface CardQueryProps {
  draft: CardDraft;
  filterNames: readonly string[];
  schema: Schema | undefined;
  runPrimary: boolean;
}

/**
 * The card's query area: the generated SQL of a builder card, or the SQL editor of any other. Someone who writes
 * no SQL gets the run bar alone.
 */
function CardQuery({ draft, filterNames, schema, runPrimary, looksReason }: CardQueryParts) {
  const { form, setForm, preview, builder } = draft;
  if (looksReason !== undefined) {
    return <LooksRunBar reason={looksReason} preview={preview} onRun={draft.run} primary={runPrimary} />;
  }
  if (builder.active && !builder.writesSql) {
    return <QuestionRunBar builder={builder} preview={preview} onRun={draft.run} primary={runPrimary} />;
  }
  if (builder.active) {
    return <BuilderQueryPanel builder={builder} preview={preview} onRun={draft.run} runPrimary={runPrimary} />;
  }
  return (
    <QueryPanel
      sql={form.sql_query}
      onSql={(sql_query) => setForm((current) => ({ ...current, sql_query }))}
      filterNames={filterNames}
      schema={schema}
      preview={preview}
      onRun={draft.run}
      runPrimary={runPrimary}
      sqlNewerThanRun={draft.sqlNewerThanRun}
      {...(builder.canReattach ? { onReattach: builder.reattach } : {})}
    />
  );
}

export function WidgetEditor({ dashboard, widget, databaseId, databases, access, looksReason, entry, chrome }: WidgetEditorProps) {
  const draft = useCardDraft(dashboard, widget, databaseId, entry, access);
  const { form, setForm, preview, builder } = draft;
  // The choice lit in the question and the lines it wrote light together, so both sides read one state.
  const [lit, setLit] = useState<string | null>(null);
  // Only the SQL editor completes names. A failure here (such as catalog_too_large) only costs that, so it is not
  // shown.
  const schema = useSchema(form.project_id, access === 'sql');
  const runPrimary = draft.status.primary === 'run';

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
      {...chrome}
    />
  );
  const settings = (
    <SettingsColumn
      form={form}
      onForm={setForm}
      isNew={widget === null}
      databases={databases}
      onDatabase={draft.setDatabase}
      result={preview.lastGood?.result ?? null}
      filters={dashboard.filters}
      values={draft.values}
      onValues={draft.setValues}
      onRun={draft.run}
      builder={builder}
      savedRows={widget?.rows === true}
      footer={access === 'looks' && widget !== null ? <DeleteCardGroup widgetId={widget.id} dashboardId={dashboard.id} backTo={draft.backTo} /> : undefined}
    />
  );
  const query = (
    <CardQuery draft={draft} filterNames={dashboard.filters.map((filter) => filter.name)} schema={schema.data} runPrimary={runPrimary} looksReason={looksReason} />
  );
  return (
    <LinkProvider value={{ lit, setLit }}>
      <Workbench onSubmit={draft.submit} header={header} settings={settings}>
        {/* The rows query is SQL, so its tab is the admin's. */}
        {access === 'sql' ? <SourceTabs dashboard={dashboard} draft={draft} schema={schema.data} sql={query} /> : query}
        <PreviewArea dashboard={dashboard} widgetId={widget?.id ?? null} draft={draft} runPrimary={runPrimary} needsDashboard={entry.needsDashboard} />
      </Workbench>
    </LinkProvider>
  );
}
