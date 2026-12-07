import { useMemo, useRef, useState, type ReactNode, type Ref, type UIEvent } from 'react';

import type { Cell, QueryResult } from '../api/types';
import { formatCell, formatDateTime, formatNumber, isIdColumn, isNumericCell } from '../features/dashboards/charts/format';
import { plural, t, type MessageKey } from '../i18n';
import { rowWindow, type Viewport } from './DataTableWindow';
import { EmptyState } from './EmptyState';
import { Icon } from './icons';
import { Amount } from './Riyal';

// A row with h-11, a header with h-9, and the max-h-96 view. Used until the
// first scroll measures the real ones; the overscan covers a wrong guess.
const FIRST_GUESS: Viewport = { offset: 0, height: 384, rowHeight: 44 };
const FIRST_GUESS_HEAD = 36;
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
  renderCell?: (column: string, cell: Cell, raw: boolean) => ReactNode;
  /** Key columns beyond `id` and `*_id`, shown as stored: the explorer's primary and foreign keys. */
  keyColumns?: ReadonlySet<string>;
  /** Columns whose numbers are riyal amounts (`visual_config.money`). */
  money?: readonly string[];
  /** Shown under the header when there are no rows. */
  emptyMessage?: MessageKey;
  /** `card` bleeds to a board cell's edges with no frame of its own; `framed` stands alone on a page. */
  variant?: 'card' | 'framed';
}

const FRAME = { card: '', framed: 'rounded-md border border-seam bg-panel' } as const;

// In a card the table fills the card's height and scrolls inside it; on a page it stops at 24rem.
const VIEW = { card: 'min-h-0 flex-1', framed: 'max-h-96' } as const;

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

/**
 * Where a column sits in every table (DESIGN.md, Data table): a number
 * column's header and values at end, so the header stands over its digits;
 * anything else at start. `flex` places a header that is a sort button.
 */
export function columnAlign(numeric: boolean) {
  return numeric ? { text: 'text-end', flex: 'justify-end' } : { text: 'text-start', flex: 'justify-start' };
}

function SortButton({ name, numeric, sort, onSort }: { name: string; numeric: boolean } & SortProps) {
  const order = ariaSort(sort, name);
  return (
    <button
      type="button"
      onClick={() => onSort(name)}
      className={`flex w-full items-center gap-1 font-medium text-ink-2 hover:text-ink ${columnAlign(numeric).flex}`}
    >
      <span className="truncate">{name}</span>
      {order !== 'none' && (
        <Icon name="chevronDown" size={12} className={order === 'ascending' ? 'rotate-180' : ''} />
      )}
    </button>
  );
}

/**
 * One cell: numbers grouped with a DECIMAL's own digits ("1,786.80"), and an
 * identifier (`raw`) as stored. Other text is shown as sent, except that a
 * date-time reads as MySQL prints it and a boolean as yes or no.
 */
export function CellText({ cell, raw = false, money = false }: { cell: Cell; raw?: boolean; money?: boolean }) {
  if (cell === null) {
    return (
      <span className="rounded-sm bg-panel-2 px-1 font-mono text-mono-small text-muted">{t('value.null')}</span>
    );
  }
  if (typeof cell === 'boolean') {
    // A TINYINT(1) arrives as true or false; the page reads it in Arabic, while CSV keeps it raw.
    return <>{t(cell ? 'value.true' : 'value.false')}</>;
  }
  if (!isNumericCell(cell)) {
    return <>{typeof cell === 'string' ? formatDateTime(cell) : String(cell)}</>;
  }
  const text = formatCell(cell, raw);
  // In a right-to-left page a leading minus would otherwise land after the digits.
  return (
    <span dir="ltr" className="font-mono text-figure">
      {money && !raw ? <Amount>{text}</Amount> : text}
    </span>
  );
}

/** Per column: whether its numbers read as stored, and whether they are amounts. */
function columnKinds(columns: string[], keyColumns?: ReadonlySet<string>, money?: readonly string[]) {
  return {
    raw: columns.map((name) => isIdColumn(name) || keyColumns?.has(name) === true),
    money: columns.map((name) => money?.includes(name) === true),
  };
}

/**
 * Columns aligned as numbers: every value is a number or NULL, and one is not
 * NULL. Deciding per column keeps a column of codes from zigzagging when only
 * some of them look like numbers.
 */
export function numericColumns({ columns, rows }: QueryResult): boolean[] {
  return columns.map(
    (_, index) =>
      rows.some((row) => (row[index] ?? null) !== null) &&
      rows.every((row) => {
        const cell = row[index] ?? null;
        return cell === null || isNumericCell(cell);
      }),
  );
}

function TableFooter({ result, variant }: Pick<DataTableProps, 'result' | 'variant'>) {
  return (
    <p className={`flex flex-wrap gap-x-3 text-label-small text-muted ${variant === 'card' ? 'px-3.5 pb-2.5' : ''}`}>
      <span>{plural('table.rows', result.rows.length, formatNumber(result.rows.length))}</span>
      {result.truncated && <span className="text-down">{t('table.truncated')}</span>}
    </p>
  );
}

interface TableHeadProps {
  columns: string[];
  /** Number columns put their header at the end, over their values. */
  numeric?: boolean[];
  rowRef: Ref<HTMLTableRowElement>;
  sorting: SortProps | null;
}

function TableHead({ columns, numeric = [], rowRef, sorting }: TableHeadProps) {
  return (
    <thead className="sticky top-0 z-1 bg-panel">
      <tr ref={rowRef}>
        {columns.map((name, index) => (
          <th
            key={index}
            scope="col"
            title={name}
            aria-sort={sorting === null ? undefined : ariaSort(sorting.sort, name)}
            className={`h-9 w-40 truncate border-b border-seam px-3.5 text-label font-medium text-muted ${columnAlign(numeric[index] === true).text}`}
          >
            {sorting === null ? name : <SortButton name={name} numeric={numeric[index] === true} {...sorting} />}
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
  frame: string;
}

/** The header stays when there are columns, so a search with no match keeps its sort in view and undoable. */
function EmptyTable({ columns, width, sorting, message, frame }: EmptyTableProps) {
  if (columns.length === 0) {
    return <EmptyState message={t(message)} />;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className={`overflow-auto ${frame}`}>
        <table className="min-w-full table-fixed border-separate border-spacing-0 text-control" style={{ width }}>
          <TableHead columns={columns} rowRef={null} sorting={sorting} />
        </table>
      </div>
      <EmptyState message={t(message)} />
    </div>
  );
}

interface TableRowsProps {
  result: QueryResult;
  numeric: boolean[];
  kinds: ReturnType<typeof columnKinds>;
  first: number;
  last: number;
  rowRef: Ref<HTMLTableRowElement>;
  renderCell: DataTableProps['renderCell'];
}

function TableRows({ result, numeric, kinds, first, last, rowRef, renderCell }: TableRowsProps) {
  return result.rows.slice(first, last).map((row, offset) => (
    <tr key={first + offset} ref={offset === 0 ? rowRef : undefined} className="hover:bg-panel-2">
      {result.columns.map((name, index) => (
        <td
          key={index}
          className={`h-11 truncate border-b border-grid px-3.5 ${columnAlign(numeric[index] === true).text}`}
        >
          {/* A value such as a DATETIME reads left to right inside a right-to-left cell, which
              would cut its start (the year). Its own box in its own direction cuts its end,
              while the cell still places the box at start, or at end for numbers. */}
          <span dir="auto" className="inline-block max-w-full truncate align-middle">
            {renderCell === undefined ? (
              <CellText cell={row[index] ?? null} raw={kinds.raw[index]} money={kinds.money[index]} />
            ) : (
              renderCell(name, row[index] ?? null, kinds.raw[index] === true)
            )}
          </span>
        </td>
      ))}
    </tr>
  ));
}

/** A query result as a table that draws only the rows in view, so 5,000 rows cost what 30 do. */
export function DataTable({
  result,
  sort = null,
  onSort,
  renderCell,
  keyColumns,
  money,
  emptyMessage = 'result.empty',
  variant = 'framed',
}: DataTableProps) {
  const headRef = useRef<HTMLTableRowElement>(null);
  const rowRef = useRef<HTMLTableRowElement>(null);
  const [viewport, setViewport] = useState(FIRST_GUESS);
  const numeric = useMemo(() => numericColumns(result), [result]);
  const kinds = useMemo(() => columnKinds(result.columns, keyColumns, money), [result.columns, keyColumns, money]);
  const sorting = onSort === undefined ? null : { sort, onSort };
  const tableWidth = `calc(var(--spacing) * ${COLUMN_SPACING * result.columns.length})`;

  if (result.rows.length === 0) {
    return <EmptyTable columns={result.columns} width={tableWidth} sorting={sorting} message={emptyMessage} frame={FRAME[variant]} />;
  }

  // The sticky header covers the top of the scroll area, so rows start below it.
  function onScroll(event: UIEvent<HTMLDivElement>) {
    const headHeight = headRef.current?.offsetHeight ?? FIRST_GUESS_HEAD;
    const rowHeight = rowRef.current?.offsetHeight ?? FIRST_GUESS.rowHeight;
    const view = event.currentTarget;
    setViewport({ offset: view.scrollTop - headHeight, height: view.clientHeight, rowHeight });
  }

  const visible = rowWindow(viewport, result.rows.length, OVERSCAN_ROWS);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div onScroll={onScroll} className={`overflow-auto ${VIEW[variant]} ${FRAME[variant]}`}>
        <table className="min-w-full table-fixed border-separate border-spacing-0 text-control" style={{ width: tableWidth }}>
          <TableHead columns={result.columns} numeric={numeric} rowRef={headRef} sorting={sorting} />
          <tbody>
            {visible.before > 0 && <tr aria-hidden="true" style={{ height: visible.before }} />}
            <TableRows result={result} numeric={numeric} kinds={kinds} first={visible.first} last={visible.last} rowRef={rowRef} renderCell={renderCell} />
            {visible.after > 0 && <tr aria-hidden="true" style={{ height: visible.after }} />}
          </tbody>
        </table>
      </div>
      <TableFooter result={result} variant={variant} />
    </div>
  );
}
