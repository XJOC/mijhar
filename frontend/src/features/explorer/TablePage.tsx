import { useMemo } from 'react';
import { Link, useParams } from 'react-router';

import type { SchemaTable } from '../../api/types';
import { DataTable } from '../../components/DataTable';
import { EmptyState } from '../../components/EmptyState';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { ApproxRows } from './ApproxRows';
import { ExplorerQueryView, UnknownTable } from './ExplorerQueryView';
import { Pager } from './Pager';
import { findTable, parseProjectId, tablesPath, useSchema } from './schema';
import { SearchBar } from './SearchBar';
import { nextSort } from './tableState';
import { useTableRows } from './useTableRows';
import { useTableState } from './useTableState';

function TableHeader({ projectId, table }: { projectId: number; table: SchemaTable }) {
  return (
    <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <h1 className="break-all text-2xl font-semibold">{table.name}</h1>
      {table.approx_rows !== null && (
        <span className="text-sm text-text-muted">
          {t('explorer.approx_before')} <ApproxRows rows={table.approx_rows} /> {t('explorer.approx_after')}
        </span>
      )}
      <Link to={tablesPath(projectId)} className="text-sm text-accent underline">
        {t('explorer.all_tables')}
      </Link>
    </header>
  );
}

function TableView({ projectId, table }: { projectId: number; table: SchemaTable }) {
  const columns = useMemo(() => new Set(table.columns.map((column) => column.name)), [table.columns]);
  const { state, update } = useTableState(columns);
  const rows = useTableRows(projectId, table.name, state);

  return (
    <div className="flex flex-col gap-4">
      <TableHeader projectId={projectId} table={table} />
      <SearchBar
        // Keyed by the applied search, so going back restarts the draft from the URL.
        key={JSON.stringify(state.search)}
        columns={table.columns.map((column) => column.name)}
        applied={state.search}
        onSearch={(search) => update({ ...state, page: 1, search })}
      />
      <Pager state={state} hasNext={rows.data?.hasNext ?? null} busy={rows.isFetching} onChange={update} />
      <ExplorerQueryView
        query={rows}
        projectId={projectId}
        loading={<Skeleton lines={10} />}
        empty={{ when: (page) => page.result.rows.length === 0, message: t('explorer.no_rows') }}
      >
        {(page) => (
          <DataTable
            result={page.result}
            sort={state.sort}
            onSort={(column) => update({ ...state, page: 1, sort: nextSort(state.sort, column) })}
          />
        )}
      </ExplorerQueryView>
    </div>
  );
}

export function TablePage() {
  const params = useParams();
  const projectId = parseProjectId(params.id);
  const name = params.table ?? '';
  const schema = useSchema(projectId ?? 0, projectId !== null);

  if (projectId === null || name === '') {
    return <EmptyState message={t('page.not_found')} />;
  }
  return (
    <ExplorerQueryView query={schema} projectId={projectId} loading={<Skeleton lines={10} />}>
      {(data) => {
        const table = findTable(data, name);
        // Keyed by name, so a jump to another table starts from a fresh view.
        return table === undefined ? (
          <UnknownTable projectId={projectId} />
        ) : (
          <TableView key={table.name} projectId={projectId} table={table} />
        );
      }}
    </ExplorerQueryView>
  );
}
