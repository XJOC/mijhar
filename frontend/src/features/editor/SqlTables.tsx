import { useState } from 'react';

import type { SchemaTable } from '../../api/types';
import { Icon } from '../../components/icons';
import { QueryView } from '../../components/QueryView';
import { t } from '../../i18n';
import type { useSchema } from '../explorer/schema';
import { FilterField } from '../workspace/FilterField';

export function matchingTables(tables: readonly SchemaTable[], text: string) {
  const needle = text.trim().toLocaleLowerCase();
  if (needle === '') return tables;
  const matches = (name: string) => name.toLocaleLowerCase().includes(needle);
  return tables.filter((table) => matches(table.name) || table.columns.some((column) => matches(column.name)));
}

/** Show the exact identifiers that can be used in SQL, including when the page is RTL. */
function TableList({ tables }: { tables: SchemaTable[] }) {
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const shown = matchingTables(tables, text);
  return (
    <>
      <FilterField label={t('editor.find_column')} value={text} onChange={setText} />
      {shown.length === 0 && <p role="status" className="text-label text-muted">{t('explorer.no_match')}</p>}
      <ul className="min-h-0 overflow-y-auto">
        {shown.map((table) => {
          const expanded = selected === table.name;
          return (
            <li key={table.name}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setSelected(expanded ? null : table.name)}
                className="flex min-h-control w-full items-center gap-1.5 rounded-sm px-1 text-control hover:bg-panel-2 aria-expanded:bg-panel-2 max-phone:min-h-11"
              >
                <Icon name={expanded ? 'chevronDown' : 'chevronForward'} size={16} className={expanded ? 'shrink-0' : 'shrink-0 rtl:-scale-x-100'} />
                <bdi dir="ltr" className="truncate font-mono" title={table.name}>{table.name}</bdi>
              </button>
              {expanded && (
                <ul dir="ltr" className="py-1 font-mono text-label">
                  {table.columns.map((column) => (
                    <li key={column.name} className="flex justify-between gap-2 px-2 py-1">
                      <span className="min-w-0 wrap-anywhere select-all">{column.name}</span>
                      <span className="text-muted">{column.type}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function SqlTables({ query }: { query: ReturnType<typeof useSchema> }) {
  return (
    <QueryView query={query} empty={{ when: (data) => data.tables.length === 0, message: t('explorer.no_tables') }}>
      {(schema) => <TableList tables={schema.tables} />}
    </QueryView>
  );
}
