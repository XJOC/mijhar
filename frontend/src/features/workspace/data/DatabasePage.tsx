import { useState } from 'react';
import { useParams } from 'react-router';

import type { Schema, WorkspaceProject } from '../../../api/types';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { EmptyState } from '../../../components/EmptyState';
import { ErrorState, NotFound } from '../../../components/ErrorState';
import { inputClass } from '../../../components/form';
import { SkeletonBar } from '../../../components/Skeleton';
import { plural, t } from '../../../i18n';
import { useProjects } from '../../admin/adminQueries';
import { useMe } from '../../auth/useMe';
import { tableLabel, type LabelIndex } from '../../builder/labels';
import { formatNumber } from '../../dashboards/charts/format';
import { useBuilderSchema } from '../../builder/useBuilderData';
import { ExplorerQueryView } from '../../explorer/ExplorerQueryView';
import { useLabelIndex } from '../../explorer/labelsQuery';
import { filterTables, parseProjectId } from '../../explorer/schema';
import { Monogram } from '../Monogram';
import { browsableProjects } from '../sections';
import { byName } from '../DataTree';
import { useWorkspaceTree } from '../useWorkspaceTree';
import { engineOf, mostRows } from './dataModel';
import { CELL_COLUMNS, seamedGridClass } from './grids';
import { TableCell } from './TableCell';

function Cells({ projectId, schema, labels, text }: { projectId: number; schema: Schema; labels: LabelIndex; text: string }) {
  const shown = byName(filterTables(schema.tables, text, (name) => tableLabel(labels, name)));
  const most = mostRows(schema.tables);
  if (shown.length === 0) {
    return <EmptyState message={t('explorer.no_match')} />;
  }
  return (
    <ul className={`${seamedGridClass} ${CELL_COLUMNS}`}>
      {shown.map((table) => (
        <TableCell key={table.name} projectId={projectId} table={table} labels={labels} most={most} />
      ))}
    </ul>
  );
}

function Headline({ project, count, engine, text, onText }: { project: WorkspaceProject | undefined; count: number | null; engine: string | null; text: string; onText: (text: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      {project === undefined ? <SkeletonBar className="h-6 w-48" /> : <Monogram name={project.name} size="lg" />}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-headline font-semibold">{project?.name}</h1>
        {count !== null && (
          <p className="text-control text-muted">
            {plural('data.tables_count', count, formatNumber(count))}
            {engine !== null && <span className="font-mono text-mono-small"> · {engine}</span>}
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
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className={`${seamedGridClass} ${CELL_COLUMNS}`}>
      {Array.from({ length: 10 }, (_, index) => (
        <div key={index} className="h-24 -ms-px -mt-px border border-seam bg-panel" />
      ))}
    </div>
  );
}

/**
 * `/data/:id`: the tables of one database as a seamed grid sorted by name,
 * each with a rule of its row count. It is a map page, so there is no column;
 * the crumbs lead back to the databases when there is more than one.
 */
export function DatabasePage() {
  const projectId = parseProjectId(useParams().id);
  const tree = useWorkspaceTree();
  const engines = useProjects(useMe().data?.role === 'admin');
  const schema = useBuilderSchema(projectId ?? 0, projectId !== null);
  const labels = useLabelIndex(projectId ?? 0, schema.data, projectId !== null);
  const [text, setText] = useState('');
  const project = tree.data?.projects.find((item) => item.id === projectId);

  if (projectId === null || (tree.isSuccess && project === undefined)) {
    return <NotFound message={t('page.not_found')} />;
  }
  if (tree.isError) {
    return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  }
  return (
    <div className="flex flex-col gap-4">
      {browsableProjects(tree.data).length > 1 && <Breadcrumbs items={[{ label: t('nav.data'), to: '/data' }]} />}
      <Headline project={project} count={schema.data?.tables.length ?? null} engine={engineOf(engines.data, projectId)} text={text} onText={setText} />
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
