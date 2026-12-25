import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { rowWindow, scrolledTo } from '../../../components/DataTableWindow';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { useMarks, type Marks } from '../drillContext';
import { useColumnsInView, type ColumnsInView, type Side } from './columnsInView';
import { formatCell, formatNumber } from './format';
import { matrixScale, type MatrixScale } from './matrix';
import type { Pivot } from './pivot';

/** One side of the table: its column, and what stands on it, as a person reads them. */
export interface PivotAxis {
  /** The column as the answer names it, which a click sends. */
  column: string;
  label: string;
  /** The names in the pivot's order: dates in words, values under the names given to them. */
  names: string[];
}

interface Props {
  pivot: Pivot;
  row: PivotAxis;
  column: PivotAxis;
  title: string;
  totals: { rows: boolean; cols: boolean };
}

// Rows drawn beyond each edge of the view in a long table.
const OVERSCAN_ROWS = 8;
// The outer cells stand on the card's own padding, and what is pinned covers the cells that pass under it.
const FIRST = 'sticky start-0 z-1 bg-panel ps-(--cell-x,14px) pe-5 text-start font-medium max-phone:pe-3';
const LAST = 'sticky end-0 bg-panel ps-5 pe-(--cell-x,14px) text-center font-semibold max-phone:static';
// The gradients are physical, so each direction has its own.
const EDGES: Record<Side, string> = { start: 'ltr:bg-linear-to-l rtl:bg-linear-to-r', end: 'ltr:bg-linear-to-r rtl:bg-linear-to-l' };
// Names of both axes stand on one line, which is a finger's height where they can be tapped.
const HEAD = 'h-9 pointer-coarse:h-11';
// On the answer stage the rows share its height, as a bar list's do, and their words grow with them.
const STAGE_ROW = 'in-[.answer-stage]:h-[clamp(40px,(100cqb_-_var(--edges))_/_var(--rows)_-_4px,72px)]';
const STAGE_TEXT = 'in-[.answer-stage]:text-[length:clamp(var(--text-figure),min(36cqb_/_var(--rows),1.9cqi),18px)]';
// By arithmetic, so a scroll sets two numbers on the region and touches no cell.
const WHOLE = 'opacity-[clamp(0,(var(--at)_-_var(--first)_+_1)_*_(var(--last)_-_var(--at)_+_1),1)]';

function useAxisMarks(names: string[], axis: string, action: 'all' | 'rows') {
  const source = useMemo(() => ({ columns: [axis], rows: names.map((name) => [name]), truncated: false }), [names, axis]);
  return useMarks(source, axis, undefined, action);
}

/** An axis's name. A long one wraps once and then ends, so every row keeps its height. */
function Name({ marks, shown, index, className }: { marks: Marks; shown: string | undefined; index: number; className: string }) {
  const words = <bdi className={`line-clamp-2 w-max leading-tight whitespace-normal ${className}`}>{shown}</bdi>;
  if (marks.target(index) === null) return words;
  return (
    <button
      type="button"
      className="-mx-1 min-h-9 cursor-pointer rounded-sm px-1 text-start underline decoration-seam-strong decoration-dotted underline-offset-4 pointer-coarse:min-h-11 transition-colors duration-150 ease-standard hover:bg-panel-2 aria-pressed:font-semibold aria-pressed:ring-1 aria-pressed:ring-accent aria-pressed:ring-inset"
      aria-pressed={marks.lit(index)}
      title={marks.hint(index) ?? undefined}
      onClick={(event) => marks.pick(index, event.nativeEvent, event.currentTarget, null)}
    >
      {words}
    </button>
  );
}

/** A figure, whose title says the whole of it where the cell rounds it. */
function Value({ cell, scale }: { cell: string | null | undefined; scale: MatrixScale }) {
  if (cell === null || cell === undefined) return <span className="text-muted" aria-label={t('pivot.none')}>—</span>;
  const exact = formatCell(cell);
  const shown = scale.write(cell);
  return <bdi dir="ltr" title={shown === exact ? undefined : exact}>{shown}</bdi>;
}

/** What a column says while it stands whole. Cut at the edge, "91,120" would read "1,120", so there it says nothing and its colour dissolves. */
function Whole({ at, children }: { at: number; children: ReactNode }) {
  return <span style={{ '--at': at } as CSSProperties} className={`block transition-opacity duration-150 ease-standard ${WHOLE}`}>{children}</span>;
}

function Tinted({ cell, at, scale }: { cell: string | null; at: number; scale: MatrixScale }) {
  const tint = scale.tint(cell);
  const colour = tint === 100 ? 'bg-accent text-on-accent' : 'bg-[color-mix(in_oklab,var(--color-accent)_var(--tint),var(--color-panel))]';
  return (
    <td className="p-0.5 last:pe-(--cell-x,2px)">
      <span
        style={{ '--tint': `${tint.toFixed(1)}%` } as CSSProperties}
        className={`flex h-10 min-w-18.5 items-center justify-center rounded-xs px-2.5 font-figure text-figure font-semibold ${colour} ${STAGE_ROW} ${STAGE_TEXT}`}
      >
        <Whole at={at}><Value cell={cell} scale={scale} /></Whole>
      </span>
    </td>
  );
}

interface MoreProps {
  side: Side;
  count: number;
  onReach: (side: Side) => void;
}

/** How many columns are out of view on one side, and the way to them. A pointer's alone: a reader has the whole table, and the arrow keys scroll it. */
function More({ side, count, onReach }: MoreProps) {
  const chevron = <Icon name="chevronForward" size={16} className={side === 'end' ? 'rtl:-scale-x-100' : 'ltr:-scale-x-100'} />;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      data-more={side}
      // Hidden from a reader, it must not take the focus either.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onReach(side)}
      className={`flex cursor-pointer items-center gap-0.5 font-medium text-accent-text after:absolute after:-inset-2 hover:underline ${side === 'end' ? 'sticky end-[calc(100%-var(--to)+10px)] ms-auto' : 'relative'}`}
    >
      {side === 'start' && chevron}
      {plural('hbar.more', count, formatNumber(count))}
      {side === 'end' && chevron}
    </button>
  );
}

// The side's name and both ways fit on one line from here on. In less, the way back waits until nothing is left ahead.
const BOTH_WAYS = 360;

function Header({ pivot, row, column, totals, view, onReach }: Props & { view: ColumnsInView | null; onReach: MoreProps['onReach'] }) {
  const marks = useAxisMarks(pivot.cols, column.column, 'rows');
  const ahead = view === null ? 0 : pivot.cols.length - 1 - view.last;
  const behind = view === null || (ahead > 0 && view.to - view.from < BOTH_WAYS) ? 0 : view.first;
  return (
    <thead className={`sticky top-0 z-3 bg-panel text-label text-muted ${STAGE_TEXT}`}>
      <tr>
        <th scope="col" data-names="" rowSpan={2} className={`${FIRST} align-bottom max-phone:whitespace-normal`}><span className={`flex items-center leading-tight ${HEAD}`}><bdi>{row.label}</bdi></span></th>
        <th scope="colgroup" colSpan={pivot.cols.length} className="h-7 text-start font-medium">
          {/* It stays in view while its columns pass under the names. */}
          <span className="flex items-center gap-3">
            <span className="sticky start-(--from) flex items-center gap-3 ps-2.5">
              <bdi>{column.label}</bdi>
              {behind > 0 && <More side="start" count={behind} onReach={onReach} />}
            </span>
            {ahead > 0 && <More side="end" count={ahead} onReach={onReach} />}
          </span>
        </th>
        {totals.rows && <th scope="col" data-totals="" rowSpan={2} className={`${LAST} align-bottom`}><span className={`flex items-center justify-center ${HEAD}`}>{t('pivot.total')}</span></th>}
      </tr>
      <tr>
        {pivot.cols.map((name, i) => (
          <th key={name} scope="col" data-column-name="" className={`${HEAD} px-2.5 text-center font-medium last:pe-(--cell-x,10px)`}>
            <Whole at={i}><Name marks={marks} index={i} shown={column.names[i]} className="mx-auto max-w-40 text-center" /></Whole>
          </th>
        ))}
      </tr>
    </thead>
  );
}

function Footer({ pivot, totals, scale }: Props & { scale: MatrixScale }) {
  if (!totals.cols) return null;
  return (
    <tfoot className={`sticky bottom-0 z-2 bg-panel text-figure font-semibold ${STAGE_TEXT}`}>
      <tr aria-rowindex={pivot.rows.length + 3} className="[&>*]:h-11 [&>*]:border-t [&>*]:border-seam-strong">
        <th scope="row" className={`${FIRST} font-semibold!`}>{t('pivot.total')}</th>
        {pivot.cols.map((col, i) => <td className="px-2.5 text-center font-figure last:pe-(--cell-x,10px)" key={col}><Whole at={i}><Value cell={pivot.sums[i]} scale={scale} /></Whole></td>)}
        {totals.rows && <td className={`${LAST} font-figure`}><Value cell={pivot.grand} scale={scale} /></td>}
      </tr>
    </tfoot>
  );
}

function Spacer({ cols, height }: { cols: number; height: number }) {
  return height > 0 ? <tr aria-hidden="true"><td colSpan={cols} className="p-0" style={{ height }} /></tr> : null;
}

interface RowsProps extends Props {
  /** The rows drawn, and the room of those above and below them. */
  range: ReturnType<typeof rowWindow>;
  scale: MatrixScale;
}

function Rows({ pivot, row, totals, range, scale }: RowsProps) {
  const marks = useAxisMarks(pivot.rows, row.column, 'all');
  const cols = pivot.cols.length + 1 + Number(totals.rows);
  return (
    <tbody>
      <Spacer cols={cols} height={range.before} />
      {pivot.rows.slice(range.first, range.last).map((label, i) => {
        const at = range.first + i;
        return (
          <tr key={label} aria-rowindex={at + 3}>
            <th scope="row" className={`${FIRST} ${STAGE_TEXT}`}>
              <Name marks={marks} index={at} shown={row.names[at]} className="max-w-72 max-phone:max-w-36" />
            </th>
            {pivot.cols.map((col, j) => <Tinted key={col} cell={pivot.cells[at]?.[j] ?? null} at={j} scale={scale} />)}
            {totals.rows && <td className={`${LAST} font-figure text-figure ${STAGE_TEXT}`}><Value cell={pivot.totals[at]} scale={scale} /></td>}
          </tr>
        );
      })}
      <Spacer cols={cols} height={range.after} />
    </tbody>
  );
}

/** Two names across each other: the higher a pair's figure, the more of the brand's colour its cell takes. */
export function PivotGrid(props: Props) {
  const { pivot, row, title, totals } = props;
  const scale = useMemo(() => matrixScale(pivot.cells), [pivot]);
  const region = useRef<HTMLDivElement>(null);
  const columns = useColumnsInView(region, pivot);
  const [view, setView] = useState({ offset: 0, height: 440, rowHeight: 44 });
  const virtual = pivot.rows.length > 100;
  const limit = Math.max(0, pivot.rows.length * view.rowHeight - view.height);
  const offset = virtual ? Math.min(view.offset, limit) : 0;
  const range = rowWindow({ ...view, offset }, pivot.rows.length, virtual ? OVERSCAN_ROWS : 100);
  const { first = 0, last = pivot.cols.length - 1, from = 0, to } = columns.view ?? {};
  return (
    <div className="relative -mx-(--cell-x,0px) flex max-h-96 min-h-0 flex-1 flex-col in-[.answer-stage]:max-h-none">
      <div
        ref={region}
        role="region"
        aria-label={`${title} · ${row.label} × ${props.column.label}`}
        tabIndex={0}
        // What the header and the totals leave is the rows' to share, and what the names and the totals leave the columns'.
        style={{
          '--rows': pivot.rows.length, '--edges': totals.cols ? '118px' : '73px',
          '--first': first, '--last': last, '--from': `${from.toFixed(1)}px`, '--to': to === undefined ? '100%' : `${to.toFixed(1)}px`,
        } as CSSProperties}
        className="min-h-0 flex-1 scroll-ps-(--from) scroll-pe-[calc(100%-var(--to))] overflow-auto focus-visible:-outline-offset-2 in-[.answer-stage]:[container-type:size]"
        onScroll={(event) => {
          if (!virtual) return;
          const el = event.currentTarget;
          const height = el.querySelector('tbody tr[aria-rowindex]')?.getBoundingClientRect().height || 44;
          const top = Math.max(0, el.scrollTop - (el.querySelector('thead')?.offsetHeight ?? 0));
          setView(scrolledTo({ offset: top, height: el.clientHeight, rowHeight: height }, pivot.rows.length, OVERSCAN_ROWS));
        }}
      >
        <table className="min-w-full border-separate border-spacing-0 whitespace-nowrap text-control" aria-rowcount={2 + pivot.rows.length + Number(totals.cols)}>
          <Header {...props} view={columns.view} onReach={columns.reach} />
          <Rows {...props} range={range} scale={scale} />
          <Footer {...props} scale={scale} />
        </table>
      </div>
      {(['start', 'end'] as const).map((side) => (
        <span key={side} data-edge={side} aria-hidden="true" className={`pointer-events-none absolute z-1 w-0 from-transparent to-panel ${EDGES[side]}`} />
      ))}
    </div>
  );
}
