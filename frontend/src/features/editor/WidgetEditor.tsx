import { useState, type ReactNode } from 'react';

import type { WorkspaceDatabase } from '../../api/types';
import { LinkProvider } from '../builder/BuilderContext';
import '../builder/builder.css';
import { useSchema } from '../explorer/schema';
import { BuilderQueryPanel } from './BuilderQueryPanel';
import { PreviewArea, type PreviewFrame } from './PreviewArea';
import { QueryPanel } from './QueryPanel';
import { SqlTables } from './SqlTables';
import { LooksRunBar } from './RunBar';
import { BuilderSwitch, QuestionSide, type Side } from './BuilderSide';
import { DatabaseGroup, SettingsColumn } from './SettingsColumn';
import { SourceTabs, type SourceExtra, type SourceTab } from './SourceTabs';
import type { CardDraft } from './useCardDraft';

export interface WidgetEditorProps {
  draft: CardDraft;
  /** The databases it may be put on: every one for the admin, else those the person uses. */
  databases: readonly WorkspaceDatabase[];
  directSql?: boolean;
  /** Why only the looks are theirs, when they are. */
  looksReason?: string | undefined;
  header: ReactNode;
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
  header: ReactNode;
  settings: ReactNode;
  tools: ReactNode;
  /** The SQL, then the preview tabs. */
  children: ReactNode;
}

/**
 * The workbench (DESIGN.md, Card editor): settings stand still at inline-start
 * while the SQL and the card share the main area. On phones it is one
 * document, and each part sets its own place in it with `order`.
 */
function Workbench({ onSubmit, header, settings, children, tools }: WorkbenchProps) {
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="builder-workbench grid h-full grid-rows-[auto_minmax(0,1fr)] max-phone:flex max-phone:h-auto max-phone:flex-col
        max-phone:[&_[role=tablist]]:flex-wrap max-phone:[&_[role=tablist]]:overflow-visible
        max-phone:[&_[role=tab]]:min-w-11 max-phone:[&_[role=tab]]:min-h-11 max-phone:[&_button.underline]:min-h-11
        max-phone:[&_button.h-control]:min-h-11 max-phone:[&_button.h-control]:h-auto max-phone:[&_button.h-control]:whitespace-normal
        max-phone:[&_:focus]:scroll-mt-topbar max-phone:[&_:focus]:scroll-mb-2"
    >
      <div className="max-phone:contents">{header}{tools}</div>
      <div className={settings === null ? 'min-h-0 min-w-0 overflow-auto max-phone:overflow-visible' : 'grid min-h-0 grid-cols-[320px_minmax(0,1fr)] max-sheet:grid-cols-[280px_minmax(0,1fr)] max-phone:flex max-phone:flex-col'}>
        {settings}
        <div className={tools ? 'flex min-h-0 min-w-0 flex-col overflow-auto max-phone:overflow-visible' : 'flex min-h-0 min-w-0 flex-col overflow-auto max-phone:contents'}>{children}</div>
      </div>
    </form>
  );
}

interface QueryAreaProps {
  draft: CardDraft;
  schema: ReturnType<typeof useSchema>;
  runPrimary: boolean;
}

/**
 * The query area: the generated SQL of a builder card, or the SQL editor of any other. Of a card on a database the
 * person does not use, the run bar alone.
 */
function CardQuery({ draft, schema, runPrimary, looksReason, directSql = false }: QueryAreaProps & Pick<WidgetEditorProps, 'looksReason' | 'directSql'>) {
  const { form, setForm, preview, builder, filters } = draft;
  if (looksReason !== undefined) {
    return <LooksRunBar reason={looksReason} preview={preview} onRun={draft.run} primary={runPrimary} />;
  }
  if (builder.active) {
    return <BuilderQueryPanel builder={builder} preview={preview} onRun={draft.run} runPrimary={runPrimary} />;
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

/** The editor shared by a card and a saved question: its settings, its query, and its preview. */
export function WidgetEditor({ draft, databases, directSql = false, looksReason, header, settings, tab, onTab, extra, preview }: WidgetEditorProps) {
  const { form, setForm, builder, access } = draft;
  // The choice lit in the question and the lines it wrote light together, so both sides read one state.
  const [lit, setLit] = useState<string | null>(null);
  // Completion and the table browser use the same schema request.
  const schema = useSchema(form.project_id, access !== 'looks');
  const choices = canUseBuilderOnly(draft) ? databases : databases.filter((db) => !db.builder_only);
  const runPrimary = draft.status.primary === 'run';

  const [side, setSide] = useState<Side>('question');
  const showSteps = builder.active && side === 'question';
  const tools = builder.active ? (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-seam bg-panel px-6 py-2 max-phone:grid max-phone:grid-cols-1 max-phone:gap-2 max-phone:px-3.5">
      <BuilderSwitch side={side} onSide={setSide} />
      <div className="min-w-0 flex-1 basis-40 phone:[&>section]:grid phone:[&>section]:grid-cols-[auto_minmax(0,1fr)] phone:[&>section]:items-center [&>section]:border-0 [&>section]:p-0 [&_select]:max-w-full phone:[&_select]:w-auto phone:[&_select]:justify-self-start [&_p]:col-span-2">
        <DatabaseGroup value={form.project_id} databases={choices} onChange={draft.setDatabase} usedOnly={access !== 'admin'} />
      </div>
    </div>
  ) : null;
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
    />
  );
  const query = (
    <>
      {showSteps && !builder.folded && <QuestionSide key={form.project_id} builder={builder} filters={draft.filters} projectId={form.project_id} />}
      <CardQuery draft={draft} schema={schema} runPrimary={runPrimary} looksReason={looksReason} directSql={directSql} />
    </>
  );
  const source = access === 'looks' ? query : <SourceTabs draft={draft} schema={schema.data} sql={query} tab={tab} onTab={onTab} extra={extra} />;
  return (
    <LinkProvider value={{ lit, setLit }}>
      <Workbench onSubmit={draft.submit} header={header} settings={showSteps ? null : column} tools={tools}>
        {directSql ? <div className="contents max-phone:order-first max-phone:block">{source}</div> : source}
        {builder.active ? (
          <div className="flex min-w-0 flex-col"><PreviewArea draft={draft} runPrimary={runPrimary} frame={preview} /></div>
        ) : <PreviewArea draft={draft} runPrimary={runPrimary} frame={preview} />}
      </Workbench>
    </LinkProvider>
  );
}
