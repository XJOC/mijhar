import { useState } from 'react';
import { useParams } from 'react-router';

import type { Schema, WorkspaceDatabase } from '../../../api/types';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { EmptyState } from '../../../components/EmptyState';
import { ErrorState, NotFound } from '../../../components/ErrorState';
import { inputClass } from '../../../components/form';
import { SkeletonBar } from '../../../components/Skeleton';
import { plural, t } from '../../../i18n';
import { tableLabel, type LabelIndex } from '../../builder/labels';
import { formatNumber } from '../../dashboards/charts/format';
import { useBuilderSchema } from '../../builder/useBuilderData';
import { ExplorerQueryView } from '../../explorer/ExplorerQueryView';
import { useLabelIndex } from '../../explorer/labelsQuery';
import { filterTables, parseProjectId } from '../../explorer/schema';
import { Monogram } from '../Monogram';
import { byName } from '../OpenTables';
import { useWorkspaceTree } from '../useWorkspaceTree';
import { engineLabel, mostRows } from './dataModel';
import { CELL_COLUMNS, useGridShape } from './grids';
import { TableCell } from './TableCell';

function Cells({ projectId, schema, labels, text }: { projectId: number; schema: Schema; labels: LabelIndex; text: string }) {
  const shown = byName(filterTables(schema.tables, text, (name) => tableLabel(labels, name)));
  const most = mostRows(schema.tables);
  const { grid, cell } = useGridShape();
  if (shown.length === 0) {
    return <EmptyState message={t('explorer.no_match')} />;
  }
  return (
    <ul className={`${grid} ${CELL_COLUMNS}`}>
      {shown.map((table) => (
        <TableCell key={table.name} projectId={projectId} table={table} labels={labels} most={most} className={cell} />
      ))}
    </ul>
  );
}

function Headline({ database, count, text, onText }: { database: WorkspaceDatabase | undefined; count: number | null; text: string; onText: (text: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      {database === undefined ? <SkeletonBar className="h-6 w-48" /> : <Monogram name={database.name} size="lg" />}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-headline font-semibold">{database?.name}</h1>
        {count !== null && (
          <p className="text-control text-muted">
            {plural('data.tables_count', count, formatNumber(count))}
            {database !== undefined && <span className="font-mono text-mono-small"> · {engineLabel(database.kind)}</span>}
          </p>
        )}
      </div>
      <input
        type="search"
        value={text}
        onChange={(event) => onText(event.target.value)}
        aria-label={t('data.filter_tables')}
        placeholder={t('data.filter_tables')}
        className={`${inputClass} max-w-xs max-phone:max-w-none`}
      />
    </div>
  );
}

function CellSkeletons() {
  const { grid, cell } = useGridShape();
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className={`${grid} ${CELL_COLUMNS}`}>
      {Array.from({ length: 10 }, (_, index) => (
        <div key={index} className={`${cell} h-24`} />
      ))}
    </div>
  );
}

/**
 * `/data/:id`: the tables of one database as a grid sorted by name,
 * each with a rule of its row count. The sidebar lists the database without
 * its tables here, so the page is the only list of them.
 */
export function DatabasePage() {
  const projectId = parseProjectId(useParams().id);
  const tree = useWorkspaceTree();
  const schema = useBuilderSchema(projectId ?? 0, projectId !== null);
  const labels = useLabelIndex(projectId ?? 0, schema.data, projectId !== null);
  const [text, setText] = useState('');
  const database = tree.data?.databases.find((item) => item.id === projectId);

  if (projectId === null || (tree.isSuccess && database === undefined)) {
    return <NotFound message={t('page.not_found')} />;
  }
  if (tree.isError) {
    return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs items={[{ label: t('nav.data') }]} />
      <Headline database={database} count={schema.data?.tables.length ?? null} text={text} onText={setText} />
      <ExplorerQueryView
        query={schema}
        projectId={projectId}
        loading={<CellSkeletons />}
        empty={{ when: (data) => data.tables.length === 0, message: t('explorer.no_tables') }}
      >
        {(data) => <Cells projectId={projectId} schema={data} labels={labels} text={text} />}
      </ExplorerQueryView>
    </div>
  );
}
