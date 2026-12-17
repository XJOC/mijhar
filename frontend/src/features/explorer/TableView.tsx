import { useMemo } from 'react';
import { Link, Navigate } from 'react-router';

import type { Cell, SchemaRelation, SchemaTable } from '../../api/types';
import { Button } from '../../components/Button';
import { CellText, DataTable } from '../../components/DataTable';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { columnLabel, displayName, type LabelIndex } from '../builder/labels';
import { ExplorerQueryView } from './ExplorerQueryView';
import { FilterBadge } from './FilterBadge';
import { LabelsSlot } from './LazyLabelsPanel';
import { NamePair } from './NamePair';
import { Pager } from './Pager';
import { SearchBar } from './SearchBar';
import { TableAdminActions } from './TableAdminActions';
import { TableExport } from './TableExport';
import { TableHeader } from './TableHeader';
import { plainName } from './plainName';
import { jumpPath, nextSort, tablePath } from './tableState';
import { useLabelsEditing } from './useLabelsEditing';
import { useTableRows } from './useTableRows';
import { useTableState } from './useTableState';

/** The first relation of each column; a column in two foreign keys leads to the first. */
function relationsByColumn(relations: SchemaRelation[]): Map<string, SchemaRelation> {
  const byColumn = new Map<string, SchemaRelation>();
  for (const relation of relations) {
    if (!byColumn.has(relation.column)) {
      byColumn.set(relation.column, relation);
    }
  }
  return byColumn;
}

/** The column names, the relation of each column, and the key columns whose numbers read as stored. */
function useTableShape(table: SchemaTable) {
  const columns = useMemo(() => new Set(table.columns.map((column) => column.name)), [table.columns]);
  const relations = useMemo(() => relationsByColumn(table.relations), [table.relations]);
  const keyColumns = useMemo(
    () => new Set([...table.columns.filter((column) => column.primary_key).map((column) => column.name), ...relations.keys()]),
    [table.columns, relations],
  );
  return { columns, relations, keyColumns };
}

interface TableProps {
  projectId: number;
  table: SchemaTable;
  labels: LabelIndex;
}

export function TableView(props: TableProps) {
  const shape = useTableShape(props.table);
  const navigation = useTableState(shape.columns, props.projectId);
  if (navigation === undefined) return <Skeleton lines={10} />;
  if (navigation === null) return <Navigate replace to={tablePath(props.projectId, props.table.name)} />;
  return <TableContent {...props} navigation={navigation} shape={shape} />;
}

interface ContentProps extends TableProps {
  navigation: NonNullable<ReturnType<typeof useTableState>>;
  shape: ReturnType<typeof useTableShape>;
}

function TableContent({ projectId, table, labels, navigation, shape }: ContentProps) {
  const { relations, keyColumns } = shape;
  const names = useLabelsEditing();
  const { state, update, jumpState, goBack } = navigation;
  const rows = useTableRows(projectId, table.name, state);

  function renderCell(column: string, cell: Cell, raw: boolean) {
    const relation = relations.get(column);
    const to = relation === undefined ? null : jumpPath(projectId, relation, cell, state.perPage);
    if (to === null || jumpState === null) {
      return <CellText cell={cell} raw={raw} />;
    }
    return (
      <Link to={to} state={jumpState} className="text-accent-text">
        <CellText cell={cell} raw={raw} />
      </Link>
    );
  }

  const result = (
    <ExplorerQueryView query={rows} projectId={projectId} loading={<Skeleton lines={10} />}>
      {(page) => (
        <DataTable
          result={page.result}
          sort={state.sort}
          onSort={(column) => update({ ...state, page: 1, sort: nextSort(state.sort, column) })}
          renderCell={renderCell}
          keyColumns={keyColumns}
          columnHeader={(column) => <NamePair name={displayName(columnLabel(labels, table.name, column), column)} />}
          emptyMessage="explorer.no_rows"
          variant="page"
        />
      )}
    </ExplorerQueryView>
  );

  // On a wider screen the view takes the page's height, so the table can fill what is left.
  return (
    <div className="flex h-full flex-col gap-4 max-phone:h-auto max-phone:[&_button]:scroll-mt-topbar">
      <TableHeader projectId={projectId} table={table} labels={labels}>
        {goBack !== null && <Button onClick={goBack}>{t('explorer.back')}</Button>}
        <TableAdminActions projectId={projectId} table={table.name} editing={names.editing} onToggleEditing={names.toggle} />
        <TableExport projectId={projectId} table={table.name} state={state} />
      </TableHeader>
      {rows.isError && result}
      <LabelsSlot projectId={projectId} table={table} names={names} />
      {state.filter !== null && (
        <FilterBadge filter={state.filter} onRemove={() => update({ ...state, page: 1, filter: null })} />
      )}
      <SearchBar
        // Keyed by the applied search, so going back restarts the draft from the URL.
        key={JSON.stringify(state.search)}
        columns={table.columns.map((column) => column.name)}
        columnText={(column) => plainName(displayName(columnLabel(labels, table.name, column), column))}
        applied={state.search}
        onSearch={(search) => update({ ...state, page: 1, search })}
      />
      <Pager state={state} hasNext={rows.data?.hasNext ?? null} busy={rows.isFetching} onChange={update} />
      {!rows.isError && result}
    </div>
  );
}
