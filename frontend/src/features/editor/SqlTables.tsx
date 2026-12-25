import { useMemo, useState } from 'react';

import type { SchemaTable } from '../../api/types';
import { Icon } from '../../components/icons';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { SIDE_HEAD } from '../builder/DeskSide';
import { columnLabel, nameSearch, tableLabel, type LabelIndex } from '../builder/labels';
import { leadCount, leadOrder, useRestOfTables } from '../builder/leadTables';
import { SearchField } from '../builder/Options';
import { Panel } from '../builder/Panel';
import { LINE_ACTION } from '../dashboards/cardTools';
import { formatNumber } from '../dashboards/charts/format';
import { useLabelIndex } from '../explorer/labelsQuery';
import type { useSchema } from '../explorer/schema';

const ROW =
  'flex min-h-10.5 w-full items-center gap-2.5 rounded-sm px-2 text-start text-control hover:bg-nav-hover focus-visible:outline-offset-[-2px] aria-expanded:bg-nav-on aria-expanded:font-bold max-phone:min-h-11';

/** The tables that hold the text in any of their names or their columns', the exact ones or the admin's. */
export function matchingTables(tables: readonly SchemaTable[], labels: LabelIndex, text: string) {
  const found = nameSearch(text);
  return tables.filter((table) =>
    found(table.name, tableLabel(labels, table.name)) || table.columns.some((column) => found(column.name, columnLabel(labels, table.name, column.name))));
}

/** The names and types exactly as SQL writes them, what each is called beside it; a press selects a whole name to copy. */
function Columns({ table, labels }: { table: SchemaTable; labels: LabelIndex }) {
  return (
    <ul className="pt-1 pb-2">
      {table.columns.map((column) => (
        <li key={column.name} className="flex min-h-9 items-center justify-between gap-3 ps-8 pe-2">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
            <bdi dir="ltr" className="min-w-0 font-mono text-code wrap-anywhere select-all">{column.name}</bdi>
            <bdi className="text-label text-muted">{columnLabel(labels, table.name, column.name)}</bdi>
          </span>
          <bdi dir="ltr" className="shrink-0 font-mono text-mono-small text-ink-2">{column.type}</bdi>
        </li>
      ))}
    </ul>
  );
}

const NOT_IN_A_NAME = /[^\p{L}\p{N}_$]+/u;

/** Whether the SQL has a table's name in it. A column or a text of the same name counts too, which only moves a table up. */
function namedIn(sql: string): (table: string) => boolean {
  const text = sql.toLowerCase();
  const words = new Set(text.split(NOT_IN_A_NAME));
  return (table) => {
    const name = table.toLowerCase();
    return words.has(name) || (NOT_IN_A_NAME.test(name) && text.includes(name));
  };
}

/** The tables the SQL reads, then the order every list of tables opens in, and how many of them show at first. */
export function openingTables(tables: readonly SchemaTable[], labels: LabelIndex, sql: string) {
  const isRead = namedIn(sql);
  const rows = tables.map((table) => ({ table, named: tableLabel(labels, table.name) !== null, read: isRead(table.name) }));
  rows.sort((a, b) => Number(b.read) - Number(a.read) || leadOrder(a, b));
  const read = rows.filter((row) => row.read).length;
  return { ordered: rows.map((row) => row.table), first: read + leadCount(rows.slice(read)) };
}

interface TableRowProps {
  table: SchemaTable;
  labels: LabelIndex;
  expanded: boolean;
  onPress: () => void;
}

function TableRow({ table, labels, expanded, onPress }: TableRowProps) {
  return (
    <li>
      <button type="button" aria-expanded={expanded} onClick={onPress} className={ROW}>
        <Icon name={expanded ? 'chevronDown' : 'chevronForward'} size={16} className={`shrink-0 text-ink-2 ${expanded ? '' : 'rtl:-scale-x-100'}`} />
        {/* The name runs left to right in a box of its own, so a long one is cut at its own end. */}
        <span className="flex min-w-0 flex-1 items-baseline justify-between gap-x-3">
          <bdi dir="ltr" title={table.name} className="min-w-0 truncate font-mono text-code">{table.name}</bdi>
          <bdi className="max-w-1/2 shrink-0 truncate text-label font-normal text-muted">{tableLabel(labels, table.name)}</bdi>
        </span>
      </button>
      {expanded && <Columns table={table} labels={labels} />}
    </li>
  );
}

function TableList({ tables, labels, sql }: { tables: SchemaTable[]; labels: LabelIndex; sql: string }) {
  const [text, setText] = useState('');
  // The one pressed, or null once it was shut. Until then the first in sight is open: columns are what SQL is written from.
  const [pressed, setPressed] = useState<string | null>();
  // The list keeps the order it opened in, so nothing moves while the SQL is written.
  const [opening] = useState(sql);
  const { ordered, first } = useMemo(() => openingTables(tables, labels, opening), [tables, labels, opening]);
  const { list, open, show } = useRestOfTables();
  const found = matchingTables(ordered, labels, text);
  const cut = text.trim() === '' && !open && found.length > first;
  const expanded = pressed === undefined ? found[0]?.name : pressed;
  return (
    <>
      <SearchField label={t('editor.find_column')} value={text} onChange={setText} />
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {found.length === 0 && <p role="status" className="px-2 py-2 text-control text-ink-2">{t('explorer.no_match')}</p>}
        <ul>
          {(cut ? found.slice(0, first) : found).map((table) => (
            <TableRow key={table.name} table={table} labels={labels} expanded={expanded === table.name} onPress={() => setPressed(expanded === table.name ? null : table.name)} />
          ))}
        </ul>
        {cut && (
          <button type="button" onClick={() => show(first)} className={`${ROW} text-ink-2`}>
            <Icon name="chevronDown" size={16} className="shrink-0" />
            {t('shelf.all_tables').replace('{count}', formatNumber(found.length))}
          </button>
        )}
      </div>
    </>
  );
}

interface SqlTablesProps {
  query: ReturnType<typeof useSchema>;
  projectId: number;
  /** What is written so far: the tables it reads lead the list. */
  sql: string;
}

/** The tables a SQL question can read, with the exact names it has to use. */
export function SqlTables({ query, projectId, sql }: SqlTablesProps) {
  const labels = useLabelIndex(projectId, query.data);
  if (query.data !== undefined && query.data.tables.length > 0) return <TableList tables={query.data.tables} labels={labels} sql={sql} />;
  return (
    <div className="px-4">
      <QueryView query={query} loading={<Skeleton lines={6} />} empty={{ when: () => true, message: t('explorer.no_tables') }}>{() => null}</QueryView>
    </div>
  );
}

interface NamedTablesProps extends SqlTablesProps {
  /** Whose tables they are, where no select over them says it already. */
  database: string | null;
}

const titleOf = (database: string | null) => (database === null ? t('editor.tables') : t('find.tables_of').replace('{name}', database));

/** Beside the SQL, where the columns of a built question stand. */
export function TablesShelf({ database, ...tables }: NamedTablesProps) {
  return (
    <>
      <div className={SIDE_HEAD}>
        <Icon name="table" />
        <h2 className="min-w-0 flex-1 text-title font-bold wrap-anywhere">{titleOf(database)}</h2>
      </div>
      <SqlTables {...tables} />
    </>
  );
}

/** On a phone, which has no room beside the SQL: a sheet over it. */
export function TablesButton({ database, ...tables }: NamedTablesProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={(event) => setAnchor(event.currentTarget)} className={LINE_ACTION}>
        <Icon name="table" />
        {t('editor.tables')}
      </button>
      {anchor !== null && (
        <Panel title={titleOf(database)} anchor={anchor} onClose={() => setAnchor(null)}>
          {/* The sheet opens on this; the search field would raise the keyboard over the names. */}
          <div data-first tabIndex={-1} role="group" aria-label={t('editor.tables')} className="flex h-[70dvh] min-h-0 flex-col pt-2.5 outline-none">
            <SqlTables {...tables} />
          </div>
        </Panel>
      )}
    </>
  );
}
