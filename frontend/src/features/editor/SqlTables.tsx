import { useMemo, useState } from 'react';

import type { SchemaTable } from '../../api/types';
import { Icon } from '../../components/icons';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { SearchField } from '../builder/Options';
import { Panel } from '../builder/Panel';
import { SIDE_HEAD } from '../builder/shelfAction';
import { LINE_ACTION } from '../dashboards/cardTools';
import type { useSchema } from '../explorer/schema';
import { usefulFirst } from '../workspace/data/dataModel';

export function matchingTables(tables: readonly SchemaTable[], text: string) {
  const needle = text.trim().toLocaleLowerCase();
  if (needle === '') return tables;
  const matches = (name: string) => name.toLocaleLowerCase().includes(needle);
  return tables.filter((table) => matches(table.name) || table.columns.some((column) => matches(column.name)));
}

/** The names and types exactly as SQL writes them; a press selects a whole name to copy. */
function Columns({ table }: { table: SchemaTable }) {
  return (
    <ul className="pt-1 pb-2">
      {table.columns.map((column) => (
        <li key={column.name} className="flex min-h-9 items-center justify-between gap-3 ps-8 pe-2">
          <bdi dir="ltr" className="min-w-0 font-mono text-code wrap-anywhere select-all">{column.name}</bdi>
          <bdi dir="ltr" className="shrink-0 font-mono text-mono-small text-ink-2">{column.type}</bdi>
        </li>
      ))}
    </ul>
  );
}

function TableList({ tables }: { tables: SchemaTable[] }) {
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  // SQL knows only the technical names, so no table counts as named here.
  const ordered = useMemo(() => usefulFirst(tables, () => false), [tables]);
  const shown = matchingTables(ordered, text);
  return (
    <>
      <SearchField label={t('editor.find_column')} value={text} onChange={setText} />
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {shown.length === 0 && <p role="status" className="px-2 py-2 text-control text-ink-2">{t('explorer.no_match')}</p>}
        <ul>
          {shown.map((table) => {
            const expanded = selected === table.name;
            return (
              <li key={table.name}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setSelected(expanded ? null : table.name)}
                  className="flex min-h-10.5 w-full items-center gap-2.5 rounded-sm px-2 text-start text-control hover:bg-nav-hover focus-visible:outline-offset-[-2px] aria-expanded:bg-nav-on aria-expanded:font-bold max-phone:min-h-11"
                >
                  <Icon name={expanded ? 'chevronDown' : 'chevronForward'} size={16} className={`shrink-0 text-ink-2 ${expanded ? '' : 'rtl:-scale-x-100'}`} />
                  {/* A box that runs left to right, so a long name is cut at its own end. */}
                  <span className="flex min-w-0 flex-1"><bdi dir="ltr" title={table.name} className="min-w-0 truncate font-mono text-code">{table.name}</bdi></span>
                </button>
                {expanded && <Columns table={table} />}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

/** The tables a SQL question can read, with the exact names it has to use. */
export function SqlTables({ query }: { query: ReturnType<typeof useSchema> }) {
  if (query.data !== undefined && query.data.tables.length > 0) return <TableList tables={query.data.tables} />;
  return (
    <div className="px-4">
      <QueryView query={query} loading={<Skeleton lines={6} />} empty={{ when: () => true, message: t('explorer.no_tables') }}>{() => null}</QueryView>
    </div>
  );
}

interface NamedTablesProps {
  query: ReturnType<typeof useSchema>;
  /** Whose tables they are, where no select over them says it already. */
  database: string | null;
}

const titleOf = (database: string | null) => (database === null ? t('editor.tables') : t('find.tables_of').replace('{name}', database));

/** Beside the SQL, where the columns of a built question stand. */
export function TablesShelf({ query, database }: NamedTablesProps) {
  return (
    <>
      <div className={SIDE_HEAD}>
        <Icon name="table" />
        <h3 className="min-w-0 flex-1 text-title font-bold wrap-anywhere">{titleOf(database)}</h3>
      </div>
      <SqlTables query={query} />
    </>
  );
}

/** On a phone, which has no room beside the SQL: a sheet over it. */
export function TablesButton({ query, database }: NamedTablesProps) {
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
            <SqlTables query={query} />
          </div>
        </Panel>
      )}
    </>
  );
}
