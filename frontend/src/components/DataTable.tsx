import { useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref, type RefObject, type UIEventHandler } from 'react';

import { TableEditing, ColumnResize, type ResizeColumn } from './ColumnResize';
import { displayedCell, dateLengths, keyLengths, layoutColumns, shownLengths } from './tableColumns';
import type { Cell, QueryResult, TableColumn } from '../api/types';
import { formatFigure } from '../features/dashboards/charts/figure';
import { formatDateTime, isMonthColumn, writtenDate } from '../features/dashboards/charts/dates';
import { formatCell, formatNumber, isIdColumn, isNumericCell } from '../features/dashboards/charts/format';
import { plural, t, type MessageKey } from '../i18n';
import { rowWindow, scrolledTo, type Viewport } from './DataTableWindow';
import { EmptyState } from './EmptyState';
import { FurtherColumns } from './FurtherColumns';
import { Icon } from './icons';
import { Amount } from './Amount';

// A row with h-11, a header with h-field, and the max-h-96 view. Used until the
// first scroll measures the real ones; the overscan covers a wrong guess.
const FIRST_GUESS: Viewport = { offset: 0, height: 384, rowHeight: 44 };
const FIRST_GUESS_HEAD = 40;
// Rows drawn beyond each edge of the view, so fast scrolling shows no blank rows.
const OVERSCAN_ROWS = 10;
type Layout = ReturnType<typeof layoutColumns>;

interface DataTableProps {
  result: QueryResult;
  columns?: readonly TableColumn[] | undefined;
  resize?: ResizeColumn | undefined;
  /** Given with `onSort`, the headers become buttons that change the sort. */
  sort?: ColumnSort | null;
  onSort?: (column: string) => void;
  /** Draws a cell in place of the plain text, such as a link to a related row, or around `shown`, what the table itself writes. */
  renderCell?: (column: string, cell: Cell, raw: boolean, shown: ReactNode) => ReactNode;
  /** Key columns beyond `id` and `*_id`, shown as stored: the explorer's primary and foreign keys. */
  keyColumns?: ReadonlySet<string>;
  /** Columns whose numbers are amounts of money (`visual_config.money`). */
  money?: readonly string[];
  /**
   * Draws a column's header in place of its stored name, such as a written name with the
   * original beside it. The stored name stays the header's `title`, its `aria-sort` and what `onSort` gets.
   */
  columnHeader?: (name: string, numeric: boolean) => ReactNode;
  /** Shown under the header when there are no rows. */
  emptyMessage?: MessageKey;
  /**
   * `card` bleeds to a board cell's edges with no frame of its own, and as an answer it writes dates in words; `framed` stands alone;
   * `page` is framed and takes the height its page leaves it.
   */
  variant?: 'card' | 'framed' | 'page';
  /** False when the screen writes its own footer, as the rows page does. */
  footer?: boolean;
}

const FRAME = { card: '', framed: 'rounded-md border border-seam bg-panel', page: 'rounded-sheet bg-panel' } as const;

// In a card the table fills the card's height and scrolls inside it. Framed, it stops at
// 24rem. On a page it grows with its rows up to the room left, and stops at 24rem on
// phones, where the page itself scrolls.
const VIEW = { card: 'min-h-0 flex-1', framed: 'max-h-96', page: 'min-h-0 max-phone:max-h-96' } as const;
const PLACE = { card: 'flex-1', framed: '', page: '' } as const;

// The outer columns start and end on a card's own padding, under its title.
const EDGE = 'first:ps-(--cell-x,14px) last:pe-(--cell-x,14px)';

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
 * column's header and values at the right in both directions, so units stand
 * under units and the header over them; anything else at start. `flex` places a
 * header that is a sort button.
 */
export function columnAlign(numeric: boolean) {
  return numeric ? { text: 'text-end rtl:text-start', flex: 'justify-end rtl:justify-start' } : { text: 'text-start', flex: 'justify-start' };
}

function SortButton({ name, header, numeric, sort, onSort }: { name: string; header: ReactNode; numeric: boolean } & SortProps) {
  const order = ariaSort(sort, name);
  return (
    <button
      type="button"
      onClick={() => onSort(name)}
      className={`-my-px flex min-h-field w-full items-center gap-1 font-medium text-ink-2 hover:text-ink ${columnAlign(numeric).flex}`}
    >
      <span className="truncate">{header}</span>
      {order !== 'none' && (
        <Icon name="chevronDown" size={14} className={order === 'ascending' ? 'rotate-180' : ''} />
      )}
    </button>
  );
}

interface CellTextProps {
  cell: Cell;
  raw?: boolean;
  money?: boolean | undefined;
  words?: boolean;
  month?: boolean | undefined;
}

/**
 * One cell: numbers grouped with a DECIMAL's own digits ("1,786.80"), an amount
 * to the halala when an average gave it more, and an identifier (`raw`) as
 * stored. Other text is shown as sent, except that a
 * boolean reads as yes or no, and a date in words where the table is a reader's
 * (`words`), without its day in a column of months, or as MySQL prints it where
 * it is a builder's.
 */
export function CellText({ cell, raw = false, money = false, words = false, month = false }: CellTextProps) {
  if (cell === null) {
    return (
      <span className="rounded-xs bg-panel-2 px-1 font-mono text-mono-small text-muted">{t('value.null')}</span>
    );
  }
  if (typeof cell === 'boolean') {
    // A TINYINT(1) arrives as true or false; the page reads it in Arabic, while CSV keeps it raw.
    return <>{t(cell ? 'value.true' : 'value.false')}</>;
  }
  if (typeof cell === 'string' && !isNumericCell(cell)) {
    const date = words ? writtenDate(cell, month) : null;
    return date !== null && month ? <span title={cell}>{date}</span> : <>{date ?? formatDateTime(cell)}</>;
  }
  const exact = formatCell(cell, raw);
  const text = money && !raw ? formatFigure(cell) : exact;
  // In a right-to-left page a leading minus would otherwise land after the digits.
  return (
    <span dir="ltr" title={text === exact ? undefined : exact} className="font-figure text-figure font-medium">
      {money && !raw ? <Amount>{text}</Amount> : text}
    </span>
  );
}

/** Per column: whether its numbers read as stored, whether they are amounts, and whether its dates are months. */
function columnKinds({ columns, rows }: QueryResult, keyColumns?: ReadonlySet<string>, money?: readonly string[]) {
  return {
    raw: columns.map((name) => isIdColumn(name, money) || keyColumns?.has(name) === true),
    money: columns.map((name) => money?.includes(name) === true),
    months: columns.map((_, index) => isMonthColumn(rows.map((row) => row[index] ?? null))),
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
    <p className={`flex flex-wrap gap-x-3 text-label-small text-muted ${variant === 'card' ? 'px-(--cell-x,14px) pt-2 pb-3' : ''}`}>
      <span>{plural('table.rows', result.rows.length, formatNumber(result.rows.length))}</span>
      {result.truncated && <span className="text-down">{t('table.truncated')}</span>}
    </p>
  );
}

interface TableRegionProps {
  region: RefObject<HTMLDivElement | null>;
  variant: keyof typeof FRAME;
  layout: Layout;
  onScroll: UIEventHandler<HTMLDivElement>;
  children: ReactNode;
}

/** The frame of a table with rows: the part that scrolls, and the way to the columns past its end. */
function TableRegion({ region, variant, layout, onScroll, children }: TableRegionProps) {
  return (
    <div className={`relative flex min-h-0 flex-col overflow-hidden ${PLACE[variant]} ${FRAME[variant]}`}>
      <div ref={region} onScroll={onScroll} className={`@container overflow-auto ${VIEW[variant]}`}>
        {children}
      </div>
      <FurtherColumns region={region} content={layout} />
    </div>
  );
}

interface TableHeadProps {
  layout: Layout;
  resize?: ResizeColumn | undefined;
  /** Number columns put their header at the right, over their digits. */
  numeric?: boolean[];
  rowRef: Ref<HTMLTableRowElement>;
  sorting: SortProps | null;
  columnHeader?: DataTableProps['columnHeader'];
}

function TableHead({ layout, resize, numeric = [], rowRef, sorting, columnHeader }: TableHeadProps) {
  return (
    <thead className="sticky top-0 z-1 bg-panel">
      <tr ref={rowRef}>
        {layout.columns.map(({ name, index, width, content, pref, units }) => {
          const header = columnHeader === undefined ? (pref?.label ?? name) : columnHeader(name, numeric[index] === true);
          // Measured against the view and not in percent, which a cell of a fixed table reads as no width at all.
          const fluid = `calc(var(--spacing) * ${String(units)} + max(0px, 100cqw - ${layout.minimum}) / ${String(layout.count)})`;
          return (
            <th
              key={index}
              scope="col"
              title={name}
              aria-sort={sorting === null ? undefined : ariaSort(sorting.sort, name)}
              data-column-name=""
              style={{ width: width ?? content ?? fluid }}
              className={`h-field ${content !== undefined ? 'w-48' : 'w-40'} relative truncate border-b border-seam px-3.5 ${EDGE} text-label font-medium text-muted ${columnAlign(numeric[index] === true).text}`}
            >
              {sorting === null ? header : <SortButton name={name} header={header} numeric={numeric[index] === true} {...sorting} />}
              {resize && <ColumnResize name={name} width={width ?? units * 4} change={resize} />}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

interface EmptyTableProps {
  layout: Layout;
  resize?: ResizeColumn | undefined;
  sorting: SortProps | null;
  message: MessageKey;
  frame: string;
  columnHeader: DataTableProps['columnHeader'];
}

/** The header stays when there are columns, so a search with no match keeps its sort in view and undoable. */
function EmptyTable({ layout, resize, sorting, message, frame, columnHeader }: EmptyTableProps) {
  if (layout.columns.length === 0) {
    return <EmptyState message={t(message)} />;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className={`@container overflow-auto ${frame}`}>
        <table className="table-fixed border-separate border-spacing-0 text-control" style={{ width: layout.width }}>
          <TableHead layout={layout} resize={resize} rowRef={null} sorting={sorting} columnHeader={columnHeader} />
        </table>
      </div>
      <EmptyState message={t(message)} />
    </div>
  );
}

interface TableRowsProps {
  layout: Layout;
  result: QueryResult;
  numeric: boolean[];
  kinds: ReturnType<typeof columnKinds>;
  first: number;
  last: number;
  rowRef: Ref<HTMLTableRowElement>;
  renderCell: DataTableProps['renderCell'];
  /** Dates in words. */
  words: boolean;
}

function TableRows({ layout, result, numeric, kinds, first, last, rowRef, renderCell, words }: TableRowsProps) {
  const editing = useContext(TableEditing);
  const content = (name: string, index: number, cell: Cell, pref?: TableColumn) => {
    const raw = kinds.raw[index] === true;
    const shown = displayedCell(pref, cell) ?? <CellText cell={cell} raw={raw} money={kinds.money[index]} words={words} month={kinds.months[index]} />;
    if (renderCell) return renderCell(name, cell, raw, shown);
    return !raw && editing?.cell && typeof cell === 'string' && cell.length
      ? editing.cell(name, cell, shown)
      : shown;
  };
  return result.rows.slice(first, last).map((row, offset) => (
    <tr key={first + offset} ref={offset === 0 ? rowRef : undefined} className="hover:bg-panel-2">
      {layout.columns.map(({ name, index, pref }) => (
        <td
          key={index}
          className={`relative h-11 truncate border-b border-grid px-3.5 ${EDGE} ${columnAlign(numeric[index] === true).text}`}
        >
          {/* A value such as a DATETIME reads left to right inside a right-to-left cell, which
              would cut its start (the year). Its own box in its own direction cuts its end,
              while the cell still places the box at start, or at the right for numbers. */}
          <span dir="auto" className={`inline-block max-w-full truncate align-middle${kinds.raw[index] === true ? ' cursor-text select-all' : ''}`}>
            {content(name, index, row[index] ?? null, pref)}
          </span>
        </td>
      ))}
    </tr>
  ));
}

type Box = Pick<HTMLElement, 'offsetHeight'>;

// The sticky header covers the top of the scroll area, so rows start below it.
export function measureView(view: Pick<HTMLElement, 'scrollTop' | 'clientHeight'>, head: Box | null, row: Box | null): Viewport {
  const headHeight = head?.offsetHeight ?? FIRST_GUESS_HEAD;
  const rowHeight = row?.offsetHeight ?? FIRST_GUESS.rowHeight;
  return { offset: view.scrollTop - headHeight, height: view.clientHeight, rowHeight };
}

function follow(view: HTMLElement, head: Box | null, row: Box | null, count: number) {
  return scrolledTo(measureView(view, head, row), count, OVERSCAN_ROWS);
}

/**
 * Calls `measure` now and again whenever `view` changes size. A table laid out
 * in a hidden tab measures zero and draws no rows; when the tab opens, the
 * view's new size measures it again.
 */
export function watchSize(view: Element, measure: () => void): () => void {
  measure();
  const observer = new ResizeObserver(() => measure());
  observer.observe(view);
  return () => observer.disconnect();
}

/** A query result as a table that draws only the rows in view, so 5,000 rows cost what 30 do. */
export function DataTable({
  result, columns: preferences, resize: onResize,
  sort = null,
  onSort,
  renderCell,
  keyColumns,
  money,
  columnHeader: header,
  emptyMessage = 'result.empty',
  variant = 'framed',
  footer = true,
}: DataTableProps) {
  const editing = useContext(TableEditing);
  const resize = onResize ?? editing?.resize;
  const columnHeader = header ?? editing?.header;
  const columns = editing?.original === true ? undefined : preferences;
  const viewRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLTableRowElement>(null);
  const rowRef = useRef<HTMLTableRowElement>(null);
  const [viewport, setViewport] = useState(FIRST_GUESS);
  const words = variant === 'card';
  const dates = useMemo(() => dateLengths(result, words), [result, words]);
  const kinds = useMemo(() => columnKinds(result, keyColumns, money), [result, keyColumns, money]);
  // An identifier is a label made of digits: it stands at the start, as names do.
  const numeric = useMemo(() => numericColumns(result).map((number, index) => number && kinds.raw[index] !== true), [result, kinds]);
  const sorting = onSort === undefined ? null : { sort, onSort };
  const keys = useMemo(() => keyLengths(result, kinds.raw), [result, kinds]);
  // An answer's table; a builder's keeps equal columns, whose headers hold buttons.
  const shown = useMemo(() => (words ? shownLengths(result, kinds.money) : undefined), [words, result, kinds]);
  const layout = useMemo(() => layoutColumns(result.columns, dates, keys, columns, shown), [result.columns, dates, keys, columns, shown]);

  // The first guess is a 24rem view; a taller one, on a page or in a tall card, is
  // measured before the first paint so its lower rows are not blank until a scroll.
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (view === null) {
      return undefined;
    }
    return watchSize(view, () => setViewport(follow(view, headRef.current, rowRef.current, result.rows.length)));
  }, [result]);

  if (result.rows.length === 0) {
    return <EmptyTable layout={layout} resize={resize} sorting={sorting} message={emptyMessage} frame={FRAME[variant]} columnHeader={columnHeader} />;
  }

  const visible = rowWindow(viewport, result.rows.length, OVERSCAN_ROWS);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <TableRegion
        region={viewRef}
        variant={variant}
        layout={layout}
        onScroll={(event) => setViewport(follow(event.currentTarget, headRef.current, rowRef.current, result.rows.length))}
      >
        <table className="table-fixed border-separate border-spacing-0 text-control" style={{ width: layout.width }}>
          <TableHead layout={layout} resize={resize} numeric={numeric} rowRef={headRef} sorting={sorting} columnHeader={columnHeader} />
          <tbody>
            {visible.before > 0 && <tr aria-hidden="true" style={{ height: visible.before }} />}
            <TableRows layout={layout} result={result} numeric={numeric} kinds={kinds} first={visible.first} last={visible.last} rowRef={rowRef} renderCell={renderCell} words={words} />
            {visible.after > 0 && <tr aria-hidden="true" style={{ height: visible.after }} />}
          </tbody>
        </table>
      </TableRegion>
      {footer && <TableFooter result={result} variant={variant} />}
    </div>
  );
}
