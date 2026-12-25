import { useContext, useMemo, useState, type ComponentProps } from 'react';

import { TableEditing } from './ColumnResize';
import { DataTable } from './DataTable';
import { nextSort, sortRows, type ColumnSort } from './tableSort';

/**
 * A reader's table. A press on a header orders the rows the page already holds, for this reader and this visit alone:
 * nothing is asked of the server, and a file or a report keeps the query's order. In the editor a header opens its
 * column's settings instead.
 */
export function SortedTable(props: Omit<ComponentProps<typeof DataTable>, 'sort' | 'onSort' | 'cut'>) {
  const { result, columns, footer = true } = props;
  const editing = useContext(TableEditing) !== null;
  const [sort, setSort] = useState<ColumnSort | null>(null);
  const sorted = useMemo(() => sortRows(result, sort, columns), [result, sort, columns]);
  if (editing) {
    return <DataTable {...props} />;
  }
  return (
    <DataTable
      {...props}
      result={sorted}
      sort={sort}
      onSort={(column) => setSort(nextSort(sort, column))}
      // A screen with its own count cannot say that the order covers only these rows.
      footer={footer || (sorted !== result && result.truncated)}
      cut={sorted === result ? 'table.truncated' : 'table.sorted_truncated'}
    />
  );
}
