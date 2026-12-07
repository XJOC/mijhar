import type { ColumnSort } from '../../components/DataTable';
import { EmptyState } from '../../components/EmptyState';
import { t } from '../../i18n';

interface EmptyPageProps {
  columns: string[];
  sort: ColumnSort | null;
  onSort: (column: string) => void;
}

function ariaSort(sort: ColumnSort | null, column: string): 'ascending' | 'descending' | 'none' {
  if (sort?.column !== column) {
    return 'none';
  }
  return sort.dir === 'asc' ? 'ascending' : 'descending';
}

/**
 * A page with no rows, such as a search with no match. `DataTable` shows only
 * a message then, so the header is drawn here with the same look, and the
 * active sort stays visible and can be undone.
 */
export function EmptyPage({ columns, sort, onSort }: EmptyPageProps) {
  // The w-40 column width of DataTable, so the header does not jump when rows return.
  const width = `calc(var(--spacing) * ${String(40 * columns.length)})`;
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-auto rounded border border-border bg-surface-raised">
        <table className="min-w-full table-fixed border-separate border-spacing-0 text-sm" style={{ width }}>
          <thead>
            <tr>
              {columns.map((name) => {
                const order = ariaSort(sort, name);
                return (
                  <th
                    key={name}
                    scope="col"
                    title={name}
                    aria-sort={order}
                    className="h-9 w-40 truncate px-3 text-start font-semibold"
                  >
                    <button type="button" onClick={() => onSort(name)} className="flex w-full items-center gap-1 text-start">
                      <span className="truncate">{name}</span>
                      {order !== 'none' && <span aria-hidden="true">{order === 'ascending' ? '▲' : '▼'}</span>}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
        </table>
      </div>
      <EmptyState message={t('explorer.no_rows')} />
    </div>
  );
}
