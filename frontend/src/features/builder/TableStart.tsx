import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useMatch } from 'react-router';

import type { Layout, SchemaTable } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { CatalogFolderContext } from '../catalog/catalogFolder';
import { catalogDestinations, catalogPath } from '../catalog/catalogRoute';
import { LINE_ACTION } from '../dashboards/cardTools';
import { formatNumber } from '../dashboards/charts/format';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { FolderPick } from '../editor/FolderPick';
import { useSubject } from '../questions/words';
import { folderOf } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { useBuilderEnv } from './BuilderContext';
import { columnLabel, rowsHeld, tableLabel, type LabelIndex } from './labels';
import { NoMatches, SearchField } from './Options';
import { suggestedName } from './outputNames';
import { rowsOf, starters } from './starters';
import { FromQuestion } from './TablePanel';
import { Id } from './ui';

const SHOWN_COLUMNS = 6;
const FIRST_ROWS = 8;

// Joined: hairlines on the one sheet. Spaced: each table is a card of its own on the ground.
const SHAPES: Record<Layout, { list: string; row: string }> = {
  seamed: { list: 'border-t border-seam', row: 'border-b border-seam' },
  spaced: { list: 'flex flex-col gap-3', row: 'rounded-sheet bg-panel px-5' },
};

const WAY =
  'inline-flex min-h-field items-center gap-2.5 rounded-sm border border-seam-strong bg-panel px-3.5 text-start text-control font-medium transition-colors duration-150 ease-standard hover:border-ink';

export interface StartRow {
  table: SchemaTable;
  named: boolean;
  /** Up to six column names, those the search matched first. */
  columns: string[];
  more: number;
}

/** The tables the search matches by any name of the table or its columns: named tables first, then the larger ones. */
export function startRows(tables: readonly SchemaTable[], labels: LabelIndex, text: string): StartRow[] {
  const needle = text.trim().toLocaleLowerCase();
  const has = (value: string | null) => value !== null && value.toLocaleLowerCase().includes(needle);
  const rows: StartRow[] = [];
  for (const table of tables) {
    const hit = (name: string) => needle !== '' && (has(name) || has(columnLabel(labels, table.name, name)));
    const names = table.columns.map((column) => column.name);
    const label = tableLabel(labels, table.name);
    if (needle !== '' && !has(table.name) && !has(label) && !names.some(hit)) continue;
    const ordered = [...names.filter(hit), ...names.filter((name) => !hit(name))];
    rows.push({
      table,
      named: label !== null,
      columns: ordered.slice(0, SHOWN_COLUMNS).map((name) => columnLabel(labels, table.name, name) ?? name),
      more: Math.max(0, names.length - SHOWN_COLUMNS),
    });
  }
  // A view has no count: it comes after the tables known to hold rows, and before those known to hold none.
  const size = (row: StartRow) => row.table.approx_rows ?? 0.5;
  return rows.sort((a, b) => Number(b.named) - Number(a.named) || size(b) - size(a));
}

/**
 * How many of the rows show before "كل الجداول": every named table, then others that hold something. Empty ones nobody
 * named are the logs and leftovers of a system, so they wait for the button unless there is nothing else.
 */
export function leadCount(rows: readonly StartRow[]): number {
  const named = rows.filter((row) => row.named).length;
  const filled = rows.filter((row) => !row.named && row.table.approx_rows !== 0).length;
  return named + Math.min(filled, Math.max(0, FIRST_ROWS - named)) || Math.min(FIRST_ROWS, rows.length);
}

/** One table, read across: its name, what it holds, and how much of it there is. */
function TableRow({ row: { table, columns, more }, shape, onPick }: { row: StartRow; shape: Layout; onPick: (table: string) => void }) {
  const { labels } = useBuilderEnv();
  const label = tableLabel(labels, table.name);
  return (
    <button
      type="button"
      onClick={() => onPick(table.name)}
      className={`group grid grid-cols-[minmax(0,17rem)_minmax(0,1fr)_auto] items-baseline gap-x-6 gap-y-0.5 py-3.75 text-start max-phone:grid-cols-[minmax(0,1fr)_auto] max-phone:gap-x-4 ${SHAPES[shape].row}`}
    >
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 underline-offset-6 group-hover:underline">
        {label !== null && <bdi className="text-title font-bold">{label}</bdi>}
        <Id className={label === null ? 'text-code font-semibold' : 'text-ink-2'}>{table.name}</Id>
      </span>
      <span className="min-w-0 text-control text-ink-2 wrap-anywhere max-phone:col-span-2 max-phone:row-start-2">
        {columns.map((name, index) => (
          <span key={name + String(index)}>
            {index > 0 && `${t('list.comma')} `}
            <bdi>{name}</bdi>
          </span>
        ))}
        {more > 0 && ` ${t('shelf.more_columns').replace('{count}', String(more))}`}
        {table.columns.length === 0 && t('shelf.no_columns')}
      </span>
      <span className="text-control font-semibold whitespace-nowrap">{rowsHeld(table.approx_rows)}</span>
    </button>
  );
}

/** The tables worth a first look, and a named button for the rest. */
function TableRows({ rows, shape, onPick, searching }: { rows: StartRow[]; shape: Layout; onPick: (table: string) => void; searching: boolean }) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const first = leadCount(rows);
  // The search always reads every table.
  const cut = !searching && !all && rows.length > first;
  // The button leaves with the press, so focus goes to the first row it brought.
  useEffect(() => {
    if (all) list.current?.querySelectorAll('button')[first]?.focus();
  }, [all, first]);
  return (
    <>
      <div ref={list} role="group" aria-label={t('builder.pick_table')} className={`grid ${SHAPES[shape].list}`}>
        {(cut ? rows.slice(0, first) : rows).map((row) => (
          <TableRow key={row.table.name} row={row} shape={shape} onPick={onPick} />
        ))}
      </div>
      {cut && (
        <button type="button" onClick={() => setAll(true)} className={`${LINE_ACTION} -ms-2.75 mt-1`}>
          <Icon name="chevronDown" />
          {t('shelf.all_tables').replace('{count}', formatNumber(rows.length))}
        </button>
      )}
    </>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h3 className="text-title font-bold">{title}</h3>
        {aside}
      </div>
      <div className="flex flex-wrap gap-2.5">{children}</div>
    </section>
  );
}

/** Questions the tables answer as they are, the first tables' first, each worded as it will be named. */
function Ready({ rows }: { rows: StartRow[] }) {
  const { schema, labels, onDef } = useBuilderEnv();
  const choices = starters({ tables: rows.map((row) => row.table) });
  if (choices.length === 0) return null;
  return (
    <Section title={t('builder.starters')}>
      {choices.map((def) => (
        <button key={JSON.stringify(def)} type="button" onClick={() => onDef?.(def)} className={WAY}>
          <ChartTypeIcon type={def.breakdowns.some((b) => b.bucket !== null) ? 'line' : 'hbar'} />
          {suggestedName(def, { labels, schema })}
        </button>
      ))}
    </Section>
  );
}

/** The catalog, for a new question whose author may write in the folder it is headed for; null where it has no place. */
function useCatalogWay() {
  const { projectId } = useBuilderEnv();
  const place = useContext(CatalogFolderContext);
  const asked = useMatch('/questions/new') !== null;
  const subject = useSubject();
  const me = useMe();
  const tree = useWorkspaceTree();
  if (place === null || !asked || subject !== 'question' || !me.isSuccess || me.isFetching || !tree.isSuccess || tree.isFetching) return null;
  const folders = catalogDestinations(me.data, tree.data, projectId)?.folders ?? [];
  // A folder no longer theirs offers nothing: another one is never put in its place in silence.
  if (!folders.some((path) => folderOf(path).id === place.folderId)) return null;
  return { ...place, folders, to: catalogPath({ projectId, folderId: place.folderId }) };
}

/** One way to start and what comes of it: two of them keep a tie to what they start from, in different ways. */
function Way({ children, note }: { children: ReactNode; note: string }) {
  return (
    <div className="flex basis-full flex-wrap items-center gap-x-4 gap-y-1">
      {children}
      <p className="min-w-0 flex-[1_1_18rem] text-control text-ink-2 text-pretty">{note}</p>
    </div>
  );
}

/** "أو بطريقة أخرى": from a saved question, from the model catalog, or in SQL. */
function OtherWays({ onSql }: { onSql: (() => void) | undefined }) {
  const catalog = useCatalogWay();
  const origin = useLocation().key;
  const sql = onSql && <button type="button" onClick={onSql} className={WAY}><Icon name="sql" />{t('shelf.sql')}</button>;
  if (catalog === null) {
    return <Section title={t('shelf.other_ways')}><FromQuestion className={WAY} />{sql}</Section>;
  }
  return (
    // The catalog keeps its questions in a folder, so the choice stands before the way that needs it.
    <Section title={t('shelf.other_ways')} aside={catalog.folders.length > 1 && <FolderPick folders={catalog.folders} value={catalog.folderId} onChange={catalog.onFolder} />}>
      <Way note={t('catalogHome.copy')}><FromQuestion className={WAY} /></Way>
      <Way note={t('catalogHome.follow')}>
        <Link to={catalog.to} state={origin} className={`${WAY} no-underline`}><Icon name="link" />{t('catalogHome.fromCatalog')}</Link>
      </Way>
      {sql}
    </Section>
  );
}

interface TableStartProps {
  onSql: (() => void) | undefined;
  /** The way back, at the end of the title's line. */
  head: ReactNode;
  /** The database select; null when there is nothing to choose. */
  database?: ReactNode;
}

/** "من أي جدول تأخذ الجواب؟": the tables with what they hold, then a ready question, then the other ways to start. */
export function TableStart({ onSql, head, database = null }: TableStartProps): ReactNode {
  const shape = useBoardLayout();
  const { schema, labels, onDef } = useBuilderEnv();
  const [text, setText] = useState('');
  const rows = startRows(schema.tables, labels, text);
  const searching = text.trim() !== '';
  const pick = (table: string) => onDef?.(rowsOf(table, schema));
  return (
    <section data-shape={shape} className="mx-auto w-full max-w-7xl px-6 pt-5 pb-15 max-phone:px-4 max-phone:pt-4">
      <div className="flex items-start justify-between gap-x-4">
        <h2 className="min-w-0 text-board-title font-bold text-pretty max-phone:text-headline">{t('shelf.start_title')}</h2>
        {head}
      </div>
      {schema.tables.length === 0 ? (
        <>{database}<p className="py-6 text-body text-ink-2">{t('shelf.no_tables')}</p></>
      ) : (
        <>
          <p className="text-body text-ink-2">{t('shelf.start_lead')}</p>
          <div className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div
              className="min-w-0 flex-[1_1_18rem] [&>label]:m-0 [&>label]:max-w-xl"
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                if (rows.length === 1 && rows[0]) pick(rows[0].table.name);
              }}
            >
              <SearchField value={text} onChange={setText} label={t('shelf.start_search')} />
            </div>
            {database}
          </div>
          {rows.length === 0 ? <NoMatches /> : <TableRows rows={rows} shape={shape} onPick={pick} searching={searching} />}
        </>
      )}
      {!searching && (
        <>
          <Ready rows={rows} />
          <OtherWays onSql={onSql} />
        </>
      )}
    </section>
  );
}
