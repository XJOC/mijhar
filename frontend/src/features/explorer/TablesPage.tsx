import { useState } from 'react';
import { Link, useParams } from 'react-router';

import type { SchemaTable } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { NotFound } from '../../components/ErrorState';
import { inputClass } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { bodyCellClass, bodyRowClass, headCellClass, tableFrameClass } from '../../components/tableStyles';
import { t } from '../../i18n';
import { displayName, tableLabel, type LabelIndex } from '../builder/labels';
import { ApproxRows } from './ApproxRows';
import { ExplorerQueryView } from './ExplorerQueryView';
import { useLabelIndex } from './labelsQuery';
import { NamePair } from './NamePair';
import { filterTables, parseProjectId, tablesPath, useSchema } from './schema';

function TableList({ projectId, tables, labels }: { projectId: number; tables: SchemaTable[]; labels: LabelIndex }) {
  const [text, setText] = useState('');
  const shown = filterTables(tables, text, (name) => tableLabel(labels, name));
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
        <div className={tableFrameClass}>
        <table className="w-full border-separate border-spacing-0 text-control">
          <thead>
            <tr>
              <th scope="col" className={headCellClass}>
                {t('explorer.table')}
              </th>
              <th scope="col" className={`${headCellClass} w-px text-end`}>
                {t('explorer.approx_rows')}
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((table) => (
              <tr key={table.name} className={bodyRowClass}>
                <td className={bodyCellClass}>
                  <Link
                    to={`${tablesPath(projectId)}/${encodeURIComponent(table.name)}`}
                    className="break-all text-accent-text"
                  >
                    <NamePair name={displayName(tableLabel(labels, table.name), table.name)} monoAlone />
                  </Link>
                </td>
                <td className={`${bodyCellClass} text-end whitespace-nowrap`}>
                  <ApproxRows rows={table.approx_rows} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </div>
  );
}

export function TablesPage() {
  const projectId = parseProjectId(useParams().id);
  const schema = useSchema(projectId ?? 0, projectId !== null);
  // Asked beside the schema, not after it, so the names cost no extra wait.
  const labels = useLabelIndex(projectId ?? 0, schema.data, projectId !== null);

  if (projectId === null) {
    return <NotFound message={t('page.not_found')} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-headline font-semibold">{t('explorer.title')}</h1>
      <ExplorerQueryView
        query={schema}
        projectId={projectId}
        loading={<Skeleton lines={8} />}
        empty={{ when: (data) => data.tables.length === 0, message: t('explorer.no_tables') }}
      >
        {(data) => <TableList projectId={projectId} tables={data.tables} labels={labels} />}
      </ExplorerQueryView>
    </div>
  );
}
