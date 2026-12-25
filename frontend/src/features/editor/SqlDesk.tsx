import { useRef, type ReactNode } from 'react';

import { useIsPhone } from '../../components/useIsPhone';
import { t } from '../../i18n';
import { DeskFrame } from '../builder/DeskFrame';
import { DeskSide, useDisplaySettings } from '../builder/DeskSide';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import type { useSchema } from '../explorer/schema';
import type { PreviewFrame } from './FramedCard';
import { QueryPanel } from './QueryPanel';
import { LooksRunBar, Run } from './RunBar';
import { SourceTabs, type SourceExtra, type SourceTab } from './SourceTabs';
import { SqlAnswer } from './SqlAnswer';
import { TablesButton, TablesShelf } from './SqlTables';
import type { CardDraft } from './useCardDraft';

interface SqlDeskProps {
  draft: CardDraft;
  head: ReactNode;
  schema: ReturnType<typeof useSchema>;
  runPrimary: boolean;
  /** Why only the looks are theirs, when they are: no SQL, and the settings always in sight. */
  looksReason?: string | undefined;
  /** SQL was asked for by name, so a phone opens on it. */
  directSql: boolean;
  tab: SourceTab;
  onTab: (tab: SourceTab) => void;
  extra?: SourceExtra | undefined;
  /** The database select; null when there is nothing to choose. */
  database: ReactNode;
  /** The one database there is, which names the tables; null beside a select. */
  onlyDatabase: string | null;
  display: ReactNode;
  slot: HTMLElement | null;
  frame: PreviewFrame | null;
}

/** The builder's desk for a question written by hand: the tables where the steps stand, and the SQL over its answer. */
export function SqlDesk({ draft, head, schema, runPrimary, looksReason, directSql, tab, onTab, extra, database, onlyDatabase, display, slot, frame }: SqlDeskProps) {
  const { form, setForm, preview, builder, filters } = draft;
  const shape = useBoardLayout();
  const phone = useIsPhone();
  const root = useRef<HTMLDivElement>(null);
  const looks = looksReason !== undefined;
  const settings = useDisplaySettings(display, root, looks);
  const tables = { query: schema, projectId: form.project_id, database: onlyDatabase, sql: form.sql_query };
  const source = looks ? (
    <LooksRunBar reason={looksReason} preview={preview} onRun={draft.run} primary={runPrimary} tellError={frame !== null} />
  ) : (
    <SourceTabs
      draft={draft}
      schema={schema.data}
      tab={tab}
      onTab={onTab}
      extra={extra}
      run={<Run preview={preview} stale={draft.sqlNewerThanRun} onRun={draft.run} primary={runPrimary} />}
      sql={
        <QueryPanel
          sql={form.sql_query}
          startOpen={directSql}
          onSql={(sql_query) => setForm((current) => ({ ...current, sql_query }))}
          filterNames={filters.map((filter) => filter.name)}
          schema={schema.data}
          tables={<TablesButton key={form.project_id} {...tables} />}
          // A question's stage gives the reason of a failure itself; a card in its row has no room for it.
          error={frame === null ? null : preview.error}
          onRun={draft.run}
          {...(builder.canReattach ? { onReattach: builder.reattach } : {})}
        />
      }
    />
  );
  // A phone has a sheet for the tables and another for the settings, so its side is the database alone.
  const side = phone && database === null ? null : (
    <DeskSide settings={settings} database={database} display={display} back={t('desk.back_tables')}>
      {!phone && !looks && <TablesShelf key={form.project_id} {...tables} />}
    </DeskSide>
  );
  return (
    <>
      <DeskFrame ref={root} shape={shape} onBoard={frame !== null} head={head} side={side}>
        {source}
        <SqlAnswer draft={draft} frame={frame} settings={settings} slot={slot} />
      </DeskFrame>
      {settings.panel}
    </>
  );
}
