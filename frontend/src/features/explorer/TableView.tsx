import { useMemo } from 'react';
import { Link, Navigate } from 'react-router';

import type { Cell, SchemaRelation, SchemaTable } from '../../api/types';
import { CellText, DataTable } from '../../components/DataTable';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { nextSort } from '../../components/tableSort';
import { t } from '../../i18n';
import { columnLabel, displayName, type LabelIndex } from '../builder/labels';
import { NAMED_ACTION } from '../dashboards/cardTools';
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
import { jumpPath, tablePath } from './tableState';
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

/** The columns under both their names, for the room these take: `columnHeader` draws them. */
function useWrittenNames(table: SchemaTable, labels: LabelIndex) {
  return useMemo(
    () => table.columns.map(({ name }) => ({ name, label: plainName(displayName(columnLabel(labels, table.name, name), name)), hidden: false })),
    [table, labels],
  );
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

/** To the table a relation was followed from. */
function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={NAMED_ACTION}>
      <Icon name="chevronForward" className="ltr:-scale-x-100" />
      {t('explorer.back')}
    </button>
  );
}

type FindRowProps = Pick<TableProps, 'table' | 'labels'> & Pick<ContentProps['navigation'], 'state' | 'update'> & { rows: ReturnType<typeof useTableRows> };

/** One row for what is looked for and which page of it, so the table starts higher. */
function FindRow({ table, labels, state, update, rows }: FindRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 [&>form]:grow">
      <SearchBar
        // Keyed by the applied search, so going back restarts the draft from the URL.
        key={JSON.stringify(state.search)}
        columns={table.columns.map((column) => column.name)}
        columnText={(column) => plainName(displayName(columnLabel(labels, table.name, column), column))}
        applied={state.search}
        onSearch={(search) => update({ ...state, page: 1, search })}
      />
      <Pager state={state} hasNext={rows.data?.hasNext ?? null} busy={rows.isFetching} onChange={update} />
    </div>
  );
}

function TableContent({ projectId, table, labels, navigation, shape }: ContentProps) {
  const { relations, keyColumns } = shape;
  const names = useLabelsEditing();
  const { state, update, jumpState, goBack } = navigation;
  const rows = useTableRows(projectId, table.name, state);
  const written = useWrittenNames(table, labels);

  function renderCell(column: string, cell: Cell, raw: boolean) {
    const relation = relations.get(column);
    const to = relation === undefined ? null : jumpPath(projectId, relation, cell, state.perPage);
    if (to === null || jumpState === null) {
      return <CellText cell={cell} raw={raw} />;
    }
    return (
      // Under a finger the whole cell is the link: a key such as 3 is one digit wide.
      <Link to={to} state={jumpState} className="text-accent-text pointer-coarse:after:absolute pointer-coarse:after:inset-0">
        <CellText cell={cell} raw={raw} />
      </Link>
    );
  }

  const result = (
    <ExplorerQueryView query={rows} projectId={projectId} loading={<Skeleton lines={10} />}>
      {(page) => (
        <DataTable
          result={page.result}
          columns={written}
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
        {goBack !== null && <BackButton onClick={goBack} />}
        <TableAdminActions projectId={projectId} table={table.name} editing={names.editing} onToggleEditing={names.toggle} />
        <TableExport projectId={projectId} table={table.name} state={state} />
      </TableHeader>
      {rows.isError && <div className="rounded-sheet bg-panel px-5 max-phone:px-4">{result}</div>}
      <LabelsSlot projectId={projectId} table={table} names={names} />
      {state.filter !== null && (
        <FilterBadge filter={state.filter} onRemove={() => update({ ...state, page: 1, filter: null })} />
      )}
      <FindRow table={table} labels={labels} state={state} update={update} rows={rows} />
      {!rows.isError && result}
    </div>
  );
}
