import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { Schema, SchemaTable } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { Icon } from '../../components/icons';
import { QueryView } from '../../components/QueryView';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv } from './BuilderContext';
import { CatalogWay } from './CatalogWay';
import { columnLabel, nameSearch, rowsHeld, tableLabel, type LabelIndex } from './labels';
import { NoMatches, SearchField } from './Options';
import { suggestedName } from './outputNames';
import { SearchLoading, StartFrame, StartLine, TablesLoading, useStartList } from './StartFrame';
import { rowsOf, starters } from './starters';
import { FromQuestion } from './TablePanel';
import { Id } from './ui';

// More than its line has room for, so a long table's names always end in the sign that there are others.
const MOST_COLUMNS = 12;
const FIRST_ROWS = 8;

const WAY =
  'inline-flex min-h-field items-center gap-2.5 rounded-sm border border-seam-strong bg-panel px-3.5 text-start text-control font-medium transition-colors duration-150 ease-standard hover:border-ink';

// Across: a sign, the name, what the table holds, and how much of it. A phone has its columns under the name.
const ROW =
  'grid min-h-15 w-full grid-cols-[auto_minmax(0,15rem)_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 py-2.5 text-start transition-colors duration-150 ease-standard hover:bg-nav-hover focus-visible:-outline-offset-2 max-phone:grid-cols-[auto_minmax(0,1fr)_auto] max-phone:gap-x-3';

export interface StartRow {
  table: SchemaTable;
  named: boolean;
  /** The search found it by its own name alone, which is then said beside the one it goes by. */
  raw: boolean;
  /** Its columns, those the search found first. */
  columns: string[];
}

/** The tables the search matches by any name of the table or its columns: named tables first, then the larger ones. */
export function startRows(tables: readonly SchemaTable[], labels: LabelIndex, text: string): StartRow[] {
  const searching = text.trim() !== '';
  const found = nameSearch(text);
  const rows: StartRow[] = [];
  for (const table of tables) {
    const called = (name: string) => columnLabel(labels, table.name, name);
    const hit = (name: string) => searching && found(name, called(name));
    const names = table.columns.map((column) => column.name);
    const label = tableLabel(labels, table.name);
    if (!found(table.name, label) && !names.some(hit)) continue;
    // One found by its own name alone is shown by it.
    const words = (name: string) => (hit(name) && !found(called(name)) ? name : (called(name) ?? name));
    const ordered = [...names.filter(hit), ...names.filter((name) => !hit(name))];
    rows.push({ table, named: label !== null, raw: searching && label !== null && found(table.name) && !found(label), columns: ordered.slice(0, MOST_COLUMNS).map(words) });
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

/** One table, read across. */
function TableRow({ row: { table, raw, columns }, onPick }: { row: StartRow; onPick: (table: string) => void }) {
  const { labels } = useBuilderEnv();
  const label = tableLabel(labels, table.name);
  return (
    <button type="button" onClick={() => onPick(table.name)} className={ROW}>
      <Icon name="table" className="text-muted" />
      <span title={table.name} className="flex min-w-0 items-baseline gap-x-2.5">
        {label === null ? <Id className="text-code font-semibold">{table.name}</Id> : <bdi className="truncate text-title font-bold">{label}</bdi>}
        {raw && <Id className="text-muted">{table.name}</Id>}
      </span>
      <span className="truncate text-label text-muted max-phone:col-span-2 max-phone:col-start-2 max-phone:row-start-2">
        {columns.map((name, index) => (
          <span key={name + String(index)}>
            {index > 0 && `${t('list.comma')} `}
            <bdi>{name}</bdi>
          </span>
        ))}
        {columns.length === 0 && t('shelf.no_columns')}
      </span>
      <span className="text-label whitespace-nowrap text-ink-2">{rowsHeld(table.approx_rows)}</span>
    </button>
  );
}

/** The tables worth a first look, and a named button for the rest. */
function TableRows({ rows, onPick, searching }: { rows: StartRow[]; onPick: (table: string) => void; searching: boolean }) {
  const look = useStartList();
  const [opened, open] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const first = leadCount(rows);
  // The search always reads every table.
  const cut = !searching && opened === null && rows.length > first;
  // The button leaves with the press, so focus goes to the first row it brought.
  useEffect(() => {
    if (opened !== null) list.current?.querySelectorAll('button')[opened]?.focus();
  }, [opened]);
  return (
    <div ref={list} role="group" aria-label={t('builder.pick_table')} className={look}>
      {rows.length === 0 && <NoMatches />}
      {(cut ? rows.slice(0, first) : rows).map((row) => <TableRow key={row.table.name} row={row} onPick={onPick} />)}
      {cut && (
        <button type="button" onClick={() => open(first)} className={`${ROW} text-control text-ink-2`}>
          <Icon name="chevronDown" className="text-muted" />
          <span className="col-span-2 max-phone:col-span-1">{t('shelf.all_tables').replace('{count}', formatNumber(rows.length))}</span>
        </button>
      )}
    </div>
  );
}

function Ways({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="mb-2.5 text-control font-semibold text-ink-2">{title}</h2>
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
    <Ways title={t('builder.starters')}>
      {choices.map((def) => (
        <button key={JSON.stringify(def)} type="button" onClick={() => onDef?.(def)} className={WAY}>
          <ChartTypeIcon type={def.breakdowns.some((b) => b.bucket !== null) ? 'line' : 'hbar'} />
          {suggestedName(def, { labels, schema })}
        </button>
      ))}
    </Ways>
  );
}

/** With a pointer the page opens ready to be typed in. A finger's keyboard would cover the tables. */
function useSearchFocus() {
  const search = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches && document.activeElement === document.body) {
      search.current?.querySelector('input')?.focus({ preventScroll: true });
    }
  }, []);
  return search;
}

/** Enter takes the one table left. */
function TableSearch({ text, onText }: { text: string; onText: (text: string) => void }) {
  const { schema, labels, onDef } = useBuilderEnv();
  const search = useSearchFocus();
  if (schema.tables.length === 0) return null;
  return (
    <div
      ref={search}
      className="*:m-0"
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        const [only, other] = startRows(schema.tables, labels, text);
        if (only !== undefined && other === undefined) onDef?.(rowsOf(only.table.name, schema));
      }}
    >
      <SearchField value={text} onChange={onText} label={t('shelf.start_search')} />
    </div>
  );
}

/** What answers it: the tables, a line each, then a ready question, then the other ways to start. */
function Answers({ text, onSql }: { text: string; onSql: (() => void) | undefined }) {
  const { projectId, schema, labels, onDef } = useBuilderEnv();
  const rows = startRows(schema.tables, labels, text);
  const searching = text.trim() !== '';
  return (
    <>
      {schema.tables.length === 0
        ? <p className="py-6 text-body text-ink-2">{t('shelf.no_tables')}</p>
        : <TableRows key={projectId} rows={rows} onPick={(table) => onDef?.(rowsOf(table, schema))} searching={searching} />}
      {!searching && (
        <>
          <Ready rows={rows} />
          <Ways title={t('shelf.other_ways')}>
            <FromQuestion className={WAY} />
            <CatalogWay className={WAY} />
            {onSql && <button type="button" onClick={onSql} className={WAY}><Icon name="sql" />{t('shelf.sql')}</button>}
          </Ways>
        </>
      )}
    </>
  );
}

interface TableStartProps {
  query: UseQueryResult<Schema>;
  head: ReactNode;
  /** The database select; null when there is nothing to choose. */
  database: ReactNode;
  onSql: (() => void) | undefined;
}

/**
 * The page a new question starts on. One line holds the search and the database through every state, so the select keeps
 * its focus as another database is read, and one whose tables could not be read leaves the way to the others.
 */
export function TableStart({ query, head, database, onSql }: TableStartProps) {
  const [text, setText] = useState('');
  const ready = query.data !== undefined;
  return (
    <StartFrame head={head}>
      <StartLine database={database}>
        {ready ? <TableSearch text={text} onText={setText} /> : query.isPending && <SearchLoading />}
      </StartLine>
      {ready ? <Answers text={text} onSql={onSql} /> : <QueryView query={query} loading={<TablesLoading />}>{() => null}</QueryView>}
    </StartFrame>
  );
}
