import { useState } from 'react';
import { Link, useParams } from 'react-router';

import type { Schema, WorkspaceDatabase } from '../../../api/types';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { buttonClass } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { ErrorState, NotFound } from '../../../components/ErrorState';
import { inputClass } from '../../../components/form';
import { Icon } from '../../../components/icons';
import { SkeletonBar } from '../../../components/Skeleton';
import { plural, t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { tableLabel, type LabelIndex } from '../../builder/labels';
import { newChoices, newQuestionAddress } from '../../create/newChoices';
import { formatNumber } from '../../dashboards/charts/format';
import { useBuilderSchema } from '../../builder/useBuilderData';
import { ExplorerQueryView } from '../../explorer/ExplorerQueryView';
import { useLabelIndex } from '../../explorer/labelsQuery';
import { filterTables, parseProjectId } from '../../explorer/schema';
import { usesDatabase } from '../../questions/access';
import { Monogram } from '../Monogram';
import { folderOf } from '../treeModel';
import { useWorkspaceTree } from '../useWorkspaceTree';
import { byName, engineLabel, mostRows } from './dataModel';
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

interface HeadlineProps {
  database: WorkspaceDatabase | undefined;
  count: number | null;
  sqlTo: string | null;
}

function Headline({ database, count, sqlTo }: HeadlineProps) {
  return (
    <header className="flex items-center gap-4 max-phone:gap-2">
      {database === undefined ? (
        <SkeletonBar className="h-6 w-48" />
      ) : (
        <div className={sqlTo === null ? '' : 'max-[360px]:hidden'}>
          <Monogram name={database.name} size="lg" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-board-title font-semibold max-phone:line-clamp-2 max-phone:text-title max-phone:whitespace-normal">{database?.name}</h1>
        {count !== null && (
          <p className="text-control text-muted">
            {plural('data.tables_count', count, formatNumber(count))}
            {database !== undefined && <span className="font-mono text-mono-small whitespace-nowrap"> · {engineLabel(database.kind)}</span>}
          </p>
        )}
      </div>
      {sqlTo !== null && (
        <Link to={sqlTo} className={`${buttonClass()} shrink-0 no-underline hover:no-underline max-phone:h-11`}>
          <Icon name="sql" />
          {t('new.sql')}
        </Link>
      )}
    </header>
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
 * each with a rule of its row count. This page is the only list of them.
 */
export function DatabasePage() {
  const projectId = parseProjectId(useParams().id);
  const admin = useMe().data?.role === 'admin';
  const tree = useWorkspaceTree();
  const schema = useBuilderSchema(projectId ?? 0, projectId !== null);
  const labels = useLabelIndex(projectId ?? 0, schema.data, projectId !== null);
  const [text, setText] = useState('');
  const database = tree.data?.databases.find((item) => item.id === projectId);
  const folder =
    tree.data === undefined || database === undefined
      ? undefined
      : newChoices(
          tree.data.projects,
          admin,
          { dashboardId: null, folderId: null },
          usesDatabase(admin, tree.data.databases, database.id),
        )?.question?.folder;
  const sqlTo = folder === undefined || database === undefined || database.builder_only ? null : newQuestionAddress(folderOf(folder).id, { sql: true, databaseId: database.id });

  if (projectId === null || (tree.isSuccess && database === undefined)) {
    return <NotFound message={t('page.not_found')} />;
  }
  if (tree.isError) {
    return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs items={[{ label: t('nav.data'), to: '/data' }]} />
      <Headline database={database} count={schema.data?.tables.length ?? null} sqlTo={sqlTo} />
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('data.filter_tables')}
        placeholder={t('data.filter_tables')}
        className={`${inputClass} max-w-80 max-phone:max-w-full`}
      />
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
