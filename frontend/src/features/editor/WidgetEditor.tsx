import { useState, useSyncExternalStore, type ReactNode } from 'react';

import type { WorkspaceDatabase } from '../../api/types';
import { LinkProvider } from '../builder/BuilderContext';
import '../builder/builder.css';
import { useSchema } from '../explorer/schema';
import { BuilderDesk } from './BuilderSide';
import { LeaveGuard } from './EditorHeader';
import type { PreviewFrame } from './FramedCard';
import { DatabaseSelect, SettingsColumn, type SettingsColumnProps } from './SettingsColumn';
import type { SourceExtra, SourceTab } from './SourceTabs';
import { SqlDesk } from './SqlDesk';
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
  settings: Pick<SettingsColumnProps, 'sized' | 'clicks' | 'footer'>;
  /** The open tab of the query area, held by the host so a failed check can open its tab. */
  tab: SourceTab;
  onTab: (tab: SourceTab) => void;
  /** A tab of the host's own beside the query: a question's filters. */
  extra?: SourceExtra | undefined;
  /** Where a card stands on its board; null for a question, which has its page to itself. */
  preview: PreviewFrame | null;
}

/** The editor's page, which is one form. On phones it is one document. */
function Workbench({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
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
      {children}
    </form>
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

/** The editor shared by a card and a saved question: one desk, over the builder's rows or over SQL written by hand. */
export function WidgetEditor({ draft, databases, directSql = false, looksReason, header, asking, settings, tab, onTab, extra, preview }: WidgetEditorProps) {
  const { form, builder, access } = draft;
  // The choice lit in the question and the lines it wrote light together, so both sides read one state.
  const [lit, setLit] = useState<string | null>(null);
  // Where the table's "التسميات والعرض" is drawn: under the display settings, wherever they are open.
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  // Completion and the table browser use the same schema request.
  const schema = useSchema(form.project_id, access !== 'looks');
  const choices = canUseBuilderOnly(draft) ? databases : databases.filter((db) => !db.builder_only);
  const runPrimary = draft.status.primary === 'run';
  const saving = useSaving(draft, asking);
  // Leaving is a browser's matter: a page drawn to text has no history to hold.
  const inBrowser = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const display = (
    <>
      <SettingsColumn draft={draft} databases={choices} {...settings} />
      <div ref={setSlot} className="px-4 pb-4 empty:hidden" />
    </>
  );
  // With one database there is nothing to choose. The builder says nothing about it; SQL names its tables by it.
  const only = choices.length === 1 && choices[0]?.id === form.project_id && choices[0].is_active ? choices[0] : null;
  const database = only !== null || access === 'looks' ? null : (
    <DatabaseSelect value={form.project_id} databases={choices} onChange={draft.setDatabase} usedOnly={access !== 'admin'} />
  );
  const shared = { draft, head: header, runPrimary, tab, onTab, extra, database, display, slot, frame: preview };
  return (
    <LinkProvider value={{ lit, setLit }}>
      <Workbench onSubmit={saving.submit}>
        {builder.active
          ? <BuilderDesk {...shared} schema={schema.data} />
          : <SqlDesk {...shared} schema={schema} looksReason={looksReason} directSql={directSql} onlyDatabase={only?.name ?? null} />}
      </Workbench>
      {saving.dialog}
      {inBrowser && draft.dirty && <LeaveGuard done={saving.done} />}
    </LinkProvider>
  );
}
