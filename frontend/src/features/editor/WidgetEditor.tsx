import { useState, useSyncExternalStore, type ReactNode } from 'react';

import type { WorkspaceDatabase } from '../../api/types';
import { LinkProvider } from '../builder/BuilderContext';
import '../builder/builder.css';
import { useSchema } from '../explorer/schema';
import { PreviewArea, type PreviewFrame } from './PreviewArea';
import { QueryPanel } from './QueryPanel';
import { SqlTables } from './SqlTables';
import { LooksRunBar } from './RunBar';
import { BuilderDesk } from './BuilderSide';
import { LeaveGuard } from './EditorHeader';
import { DatabaseGroup, SettingsColumn } from './SettingsColumn';
import { SourceTabs, type SourceExtra, type SourceTab } from './SourceTabs';
import type { CardDraft } from './useCardDraft';
import { useWritten } from './useLeaveGuard';

export interface WidgetEditorProps {
  draft: CardDraft;
  /** The databases it may be put on: every one for the admin, else those the person uses. */
  databases: readonly WorkspaceDatabase[];
  directSql?: boolean;
  /** Why only the looks are theirs, when they are. */
  looksReason?: string | undefined;
  header: ReactNode;
  /** What the save asks for first. `ready` holds it while something else is in the way. */
  asking?: { ready: () => boolean; dialog: (save: (title: string) => void, close: () => void) => ReactNode } | undefined;
  settings: {
    /** At the foot of the column. */
    footer?: ReactNode;
    /** A card has a size on its board; a question has none. */
    sized: boolean;
    /** Offer the click switch, which the server ignores for whoever has the looks alone. */
    clicks: boolean;
  };
  /** The open tab of the query area, held by the host so a failed check can open its tab. */
  tab: SourceTab;
  onTab: (tab: SourceTab) => void;
  /** A tab of the host's own beside the query: a question's filters. */
  extra?: SourceExtra | undefined;
  preview: PreviewFrame;
}

interface WorkbenchProps {
  onSubmit: () => void;
  /** Over the SQL screen; the desk places its own. */
  header: ReactNode;
  children: ReactNode;
}

/** The editor's page: its head, and under it the desk or the SQL screen. On phones it is one document. */
function Workbench({ onSubmit, header, children }: WorkbenchProps) {
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="builder-workbench flex h-full flex-col [&>:last-child]:min-h-0 [&>:last-child]:flex-1 max-phone:h-auto
        max-phone:[&_[role=tablist]]:flex-wrap max-phone:[&_[role=tablist]]:overflow-visible
        max-phone:[&_[role=tab]]:min-w-11 max-phone:[&_[role=tab]]:min-h-11 max-phone:[&_button.underline]:min-h-11
        max-phone:[&_button.h-control]:min-h-11 max-phone:[&_button.h-control]:h-auto max-phone:[&_button.h-control]:whitespace-normal
        max-phone:[&_:focus]:scroll-mt-topbar max-phone:[&_:focus]:scroll-mb-2"
    >
      {header !== null && <div className="border-b border-seam pb-3">{header}</div>}
      {children}
    </form>
  );
}

/**
 * The SQL screen (DESIGN.md, Card editor): settings stand still at inline-start while the SQL and the card share
 * the main area. On phones each part sets its own place with `order`.
 */
function SqlScreen({ settings, children }: { settings: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-0 grid-cols-[320px_minmax(0,1fr)] max-sheet:grid-cols-[280px_minmax(0,1fr)] max-phone:flex max-phone:flex-col">
      {settings}
      <div className="flex min-h-0 min-w-0 flex-col overflow-auto max-phone:contents">{children}</div>
    </div>
  );
}

interface QueryAreaProps {
  draft: CardDraft;
  schema: ReturnType<typeof useSchema>;
  runPrimary: boolean;
}

/** The SQL editor of a card that is not a builder card, or the run bar alone for one whose looks alone are theirs. */
function CardQuery({ draft, schema, runPrimary, looksReason, directSql = false }: QueryAreaProps & Pick<WidgetEditorProps, 'looksReason' | 'directSql'>) {
  const { form, setForm, preview, builder, filters } = draft;
  if (looksReason !== undefined) {
    return <LooksRunBar reason={looksReason} preview={preview} onRun={draft.run} primary={runPrimary} />;
  }
  return (
    <QueryPanel
      sql={form.sql_query}
      startOpen={directSql}
      onSql={(sql_query) => setForm((current) => ({ ...current, sql_query }))}
      filterNames={filters.map((filter) => filter.name)}
      schema={schema.data}
      tables={<SqlTables key={form.project_id} query={schema} />}
      preview={preview}
      onRun={draft.run}
      runPrimary={runPrimary}
      sqlNewerThanRun={draft.sqlNewerThanRun}
      {...(builder.canReattach ? { onReattach: builder.reattach } : {})}
    />
  );
}

// A database change must not carry hand-written sources into a visual-only grant.
function canUseBuilderOnly({ builder, form }: CardDraft) {
  if (!builder.active || form.rows_sql.trim()) return false;
  for (let stage = form.builder; stage; stage = stage.source ?? null) {
    if (stage.computed.length) return false;
  }
  return true;
}

type SqlCardProps = QueryAreaProps & Pick<WidgetEditorProps, 'looksReason' | 'directSql' | 'tab' | 'onTab' | 'extra'> & {
  column: ReactNode;
  answer: ReactNode;
};

/** A SQL card, or one whose looks alone are theirs: the screen it has always had. */
function SqlCard({ draft, schema, runPrimary, looksReason, directSql = false, tab, onTab, extra, column, answer }: SqlCardProps) {
  const query = <CardQuery draft={draft} schema={schema} runPrimary={runPrimary} looksReason={looksReason} directSql={directSql} />;
  const source = draft.access === 'looks' ? query : <SourceTabs draft={draft} schema={schema.data} sql={query} tab={tab} onTab={onTab} extra={extra} />;
  return (
    <SqlScreen settings={column}>
      {directSql ? <div className="contents max-phone:order-first max-phone:block">{source}</div> : source}
      {answer}
    </SqlScreen>
  );
}

const subscribeNothing = () => () => undefined;

/** The save, and what the host asks for before it. */
function useSaving(draft: CardDraft, asking: WidgetEditorProps['asking']) {
  const [asked, setAsked] = useState(false);
  const { send, done } = useWritten();
  const save = (title?: string) => {
    const next = draft.toSave(title);
    if (next === null) return;
    send(next);
    draft.save.run(next);
  };
  return {
    done,
    submit: () => {
      if (asking === undefined) save();
      else if (!draft.status.saveDisabled && asking.ready()) setAsked(true);
    },
    dialog: asked && asking !== undefined ? asking.dialog(save, () => setAsked(false)) : null,
  };
}

/** The editor shared by a card and a saved question: the desk for a builder card, the SQL screen for any other. */
export function WidgetEditor({ draft, databases, directSql = false, looksReason, header, asking, settings, tab, onTab, extra, preview }: WidgetEditorProps) {
  const { form, setForm, builder, access } = draft;
  // The choice lit in the question and the lines it wrote light together, so both sides read one state.
  const [lit, setLit] = useState<string | null>(null);
  // Completion and the table browser use the same schema request.
  const schema = useSchema(form.project_id, access !== 'looks');
  const choices = canUseBuilderOnly(draft) ? databases : databases.filter((db) => !db.builder_only);
  const runPrimary = draft.status.primary === 'run';
  const saving = useSaving(draft, asking);
  // Leaving is a browser's matter: a page drawn to text has no history to hold.
  const inBrowser = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const column = (
    <SettingsColumn
      form={form}
      onForm={setForm}
      isNew={draft.isNew}
      databases={choices}
      onDatabase={draft.setDatabase}
      result={draft.preview.lastGood?.result ?? null}
      filters={draft.filters}
      values={draft.values}
      onValues={draft.setValues}
      onRun={draft.run}
      builder={builder}
      access={access}
      savedRows={draft.savedRows}
      sized={settings.sized}
      clicks={settings.clicks}
      footer={settings.footer}
      bare={builder.active}
    />
  );
  // With one database there is nothing to choose, so the desk says nothing about it.
  const only = choices.length === 1 && choices[0]?.id === form.project_id && choices[0].is_active;
  return (
    <LinkProvider value={{ lit, setLit }}>
      <Workbench onSubmit={saving.submit} header={builder.active ? null : header}>
        {builder.active ? (
          <BuilderDesk
            draft={draft}
            head={header}
            schema={schema.data}
            runPrimary={runPrimary}
            tab={tab}
            onTab={onTab}
            extra={extra}
            database={only ? null : <DatabaseGroup inline value={form.project_id} databases={choices} onChange={draft.setDatabase} usedOnly={access !== 'admin'} />}
            display={column}
            frame={preview}
          />
        ) : <SqlCard {...{ draft, schema, runPrimary, looksReason, directSql, tab, onTab, extra, column }} answer={<PreviewArea draft={draft} runPrimary={runPrimary} frame={preview} />} />}
      </Workbench>
      {saving.dialog}
      {inBrowser && draft.dirty && <LeaveGuard done={saving.done} />}
    </LinkProvider>
  );
}
