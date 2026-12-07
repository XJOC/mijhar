import { useState } from 'react';
import { Link, useParams } from 'react-router';

import type { SchemaTable } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { inputClass } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { ApproxRows } from './ApproxRows';
import { ExplorerQueryView } from './ExplorerQueryView';
import { filterTables, parseProjectId, tablesPath, useSchema } from './schema';

function TableList({ projectId, tables }: { projectId: number; tables: SchemaTable[] }) {
  const [text, setText] = useState('');
  const shown = filterTables(tables, text);
  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('explorer.filter_tables')}
        placeholder={t('explorer.filter_tables')}
        className={`${inputClass} max-w-sm`}
      />
      {shown.length === 0 ? (
        <EmptyState message={t('explorer.no_match')} />
      ) : (
        <table className="w-full border-separate border-spacing-0 rounded border border-border bg-surface-raised text-sm">
          <thead>
            <tr>
              <th scope="col" className="border-b border-border px-3 py-2 text-start font-semibold">
                {t('explorer.table')}
              </th>
              <th scope="col" className="w-px whitespace-nowrap border-b border-border px-3 py-2 text-start font-semibold">
                {t('explorer.approx_rows')}
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((table) => (
              <tr key={table.name}>
                <td className="border-b border-border px-3 py-2">
                  <Link
                    to={`${tablesPath(projectId)}/${encodeURIComponent(table.name)}`}
                    className="break-all text-accent underline"
                  >
                    {table.name}
                  </Link>
                </td>
                <td className="whitespace-nowrap border-b border-border px-3 py-2">
                  <ApproxRows rows={table.approx_rows} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function TablesPage() {
  const projectId = parseProjectId(useParams().id);
  const schema = useSchema(projectId ?? 0, projectId !== null);

  if (projectId === null) {
    return <EmptyState message={t('page.not_found')} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t('explorer.title')}</h1>
      <ExplorerQueryView
        query={schema}
        projectId={projectId}
        loading={<Skeleton lines={8} />}
        empty={{ when: (data) => data.tables.length === 0, message: t('explorer.no_tables') }}
      >
        {(data) => <TableList projectId={projectId} tables={data.tables} />}
      </ExplorerQueryView>
    </div>
  );
}
