import { useMemo, useRef, useState, type ReactNode, type Ref, type UIEvent } from 'react';

import type { Cell, QueryResult } from '../api/types';
import { formatNumber, isNumericCell } from '../features/dashboards/charts/format';
import { t, type MessageKey } from '../i18n';
import { rowWindow, type Viewport } from './DataTableWindow';
import { EmptyState } from './EmptyState';

// A row with h-9 at the default font size, and the max-h-96 view. Used until
// the first scroll measures the real ones; the overscan covers a wrong guess.
const FIRST_GUESS: Viewport = { offset: 0, height: 384, rowHeight: 36 };
// Rows drawn beyond each edge of the view, so fast scrolling shows no blank rows.
const OVERSCAN_ROWS = 10;
// Every column gets the width of w-40, so widths stay put as rows scroll in and out.
const COLUMN_SPACING = 40;

interface DataTableProps {
  result: QueryResult;
  /** Given with `onSort`, the headers become buttons that change the sort. */
  sort?: ColumnSort | null;
  onSort?: (column: string) => void;
  /** Draws a cell in place of the plain text, such as a link to a related row. */
  renderCell?: (column: string, cell: Cell) => ReactNode;
  /** Shown under the header when there are no rows. */
  emptyMessage?: MessageKey;
}

export interface ColumnSort {
  column: string;
  dir: 'asc' | 'desc';
}

interface SortProps {
  sort: ColumnSort | null;
  onSort: (column: string) => void;
}

function ariaSort(sort: ColumnSort | null, column: string): 'ascending' | 'descending' | 'none' {
  if (sort?.column !== column) {
    return 'none';
  }
  return sort.dir === 'asc' ? 'ascending' : 'descending';
}

function SortButton({ name, sort, onSort }: { name: string } & SortProps) {
  const order = ariaSort(sort, name);
  return (
    <button type="button" onClick={() => onSort(name)} className="flex w-full items-center gap-1 text-start">
      <span className="truncate">{name}</span>
      {order !== 'none' && <span aria-hidden="true">{order === 'ascending' ? '▲' : '▼'}</span>}
    </button>
  );
}

/**
 * The cell as the server sent it: numbers are not regrouped, so IDs and codes
 * read as stored, and a DECIMAL keeps its trailing zeros ("47.10").
 */
export function CellText({ cell }: { cell: Cell }) {
  if (cell === null) {
    return (
      <span className="rounded bg-surface px-1 font-mono text-xs text-text-muted">{t('value.null')}</span>
    );
  }
  // In a right-to-left page a leading minus would otherwise land after the digits.
  return isNumericCell(cell) ? <span dir="ltr">{String(cell)}</span> : <>{String(cell)}</>;
}

/**
 * Columns aligned as numbers: every value is a number or NULL, and one is not
 * NULL. Deciding per column keeps a column of codes from zigzagging when only
 * some of them look like numbers.
 */
function numericColumns({ columns, rows }: QueryResult): boolean[] {
  return columns.map(
    (_, index) =>
      rows.some((row) => (row[index] ?? null) !== null) &&
      rows.every((row) => {
        const cell = row[index] ?? null;
        return cell === null || isNumericCell(cell);
      }),
  );
}

function TableFooter({ result }: DataTableProps) {
  return (
    <p className="flex flex-wrap gap-x-3 text-xs text-text-muted">
      <span>
        {t('table.row_count')}{' '}
        <span dir="ltr" className="tabular-nums">
          {formatNumber(result.rows.length)}
        </span>
      </span>
      {result.truncated && <span className="text-negative">{t('table.truncated')}</span>}
    </p>
  );
}

interface TableHeadProps {
  columns: string[];
  rowRef: Ref<HTMLTableRowElement>;
  sorting: SortProps | null;
}

function TableHead({ columns, rowRef, sorting }: TableHeadProps) {
  return (
    <thead className="sticky top-0 bg-surface-raised">
      <tr ref={rowRef}>
        {columns.map((name, index) => (
          <th
            key={index}
            scope="col"
            title={name}
            aria-sort={sorting === null ? undefined : ariaSort(sorting.sort, name)}
            className="h-9 w-40 truncate border-b border-border px-3 text-start font-semibold"
          >
            {sorting === null ? name : <SortButton name={name} {...sorting} />}
          </th>
        ))}
      </tr>
    </thead>
  );
}

interface EmptyTableProps {
  columns: string[];
  width: string;
  sorting: SortProps | null;
  message: MessageKey;
}

/** The header stays when there are columns, so a search with no match keeps its sort in view and undoable. */
function EmptyTable({ columns, width, sorting, message }: EmptyTableProps) {
  if (columns.length === 0) {
    return <EmptyState message={t(message)} />;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-auto rounded border border-border bg-surface-raised">
        <table className="min-w-full table-fixed border-separate border-spacing-0 text-sm" style={{ width }}>
          <TableHead columns={columns} rowRef={null} sorting={sorting} />
        </table>
      </div>
      <EmptyState message={t(message)} />
    </div>
  );
}

/** A query result as a table that draws only the rows in view, so 5,000 rows cost what 30 do. */
export function DataTable({ result, sort = null, onSort, renderCell, emptyMessage = 'result.empty' }: DataTableProps) {
  const headRef = useRef<HTMLTableRowElement>(null);
  const [viewport, setViewport] = useState(FIRST_GUESS);
  const numeric = useMemo(() => numericColumns(result), [result]);
  const sorting = onSort === undefined ? null : { sort, onSort };
  const tableWidth = `calc(var(--spacing) * ${COLUMN_SPACING * result.columns.length})`;

  if (result.rows.length === 0) {
    return <EmptyTable columns={result.columns} width={tableWidth} sorting={sorting} message={emptyMessage} />;
  }

  // Header cells have the same classes as body cells, so the header row gives
  // the real row height at the current font size.
  function onScroll(event: UIEvent<HTMLDivElement>) {
    const rowHeight = headRef.current?.offsetHeight ?? FIRST_GUESS.rowHeight;
    const view = event.currentTarget;
    setViewport({ offset: view.scrollTop - rowHeight, height: view.clientHeight, rowHeight });
  }

  const visible = rowWindow(viewport, result.rows.length, OVERSCAN_ROWS);

  return (
    <div className="flex flex-col gap-2">
      <div onScroll={onScroll} className="max-h-96 overflow-auto rounded border border-border bg-surface-raised">
        <table
          className="min-w-full table-fixed border-separate border-spacing-0 text-sm tabular-nums"
          style={{ width: tableWidth }}
        >
          <TableHead columns={result.columns} rowRef={headRef} sorting={sorting} />
          <tbody>
            {visible.before > 0 && <tr aria-hidden="true" style={{ height: visible.before }} />}
            {result.rows.slice(visible.first, visible.last).map((row, offset) => (
              <tr key={visible.first + offset}>
                {result.columns.map((name, index) => (
                  <td
                    key={index}
                    className={`h-9 truncate border-b border-border px-3 ${numeric[index] === true ? 'text-end' : ''}`}
                  >
                    {renderCell === undefined ? (
                      <CellText cell={row[index] ?? null} />
                    ) : (
                      renderCell(name, row[index] ?? null)
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {visible.after > 0 && <tr aria-hidden="true" style={{ height: visible.after }} />}
          </tbody>
        </table>
      </div>
      <TableFooter result={result} />
    </div>
  );
}
