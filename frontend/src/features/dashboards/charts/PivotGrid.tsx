import { useMemo, useState, type CSSProperties } from 'react';

import { rowWindow } from '../../../components/DataTableWindow';
import { t } from '../../../i18n';
import { useMarks, type Marks } from '../drillContext';
import { formatCell } from './format';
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

// The outer cells stand on the card's own padding, and what is pinned covers the cells that pass under it. They dissolve
// at its edge: cut there, "91,120" would read "1,120". The gradients are physical, so each direction has its own.
const FIRST =
  'sticky start-0 z-1 from-transparent to-panel to-[16px] ps-(--cell-x,14px) pe-8 text-start font-medium ltr:bg-linear-to-l rtl:bg-linear-to-r';
const LAST =
  'sticky end-0 from-transparent to-panel to-[16px] ps-8 pe-(--cell-x,14px) text-center font-semibold ltr:bg-linear-to-r rtl:bg-linear-to-l max-phone:static';
// Names of both axes stand on one line, which is a finger's height where they can be tapped.
const HEAD = 'h-9 pointer-coarse:h-11';
// On the answer stage the rows share its height, as a bar list's do, and their words grow with them.
const STAGE_ROW = 'in-[.answer-stage]:h-[clamp(40px,(100cqb_-_var(--edges))_/_var(--rows)_-_4px,72px)]';
const STAGE_TEXT = 'in-[.answer-stage]:text-[length:clamp(var(--text-figure),min(36cqb_/_var(--rows),1.9cqi),18px)]';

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

function Tinted({ cell, scale }: { cell: string | null; scale: MatrixScale }) {
  const tint = scale.tint(cell);
  const colour = tint === 100 ? 'bg-accent text-on-accent' : 'bg-[color-mix(in_oklab,var(--color-accent)_var(--tint),var(--color-panel))]';
  return (
    <td className="p-0.5 last:pe-(--cell-x,2px)">
      <span
        style={{ '--tint': `${tint.toFixed(1)}%` } as CSSProperties}
        className={`flex h-10 min-w-18.5 items-center justify-center rounded-xs px-2.5 font-figure text-figure font-semibold ${colour} ${STAGE_ROW} ${STAGE_TEXT}`}
      >
        <Value cell={cell} scale={scale} />
      </span>
    </td>
  );
}

function Header({ pivot, row, column, totals }: Props) {
  const marks = useAxisMarks(pivot.cols, column.column, 'rows');
  return (
    <thead className={`sticky top-0 z-3 bg-panel text-label text-muted ${STAGE_TEXT}`}>
      <tr>
        <th scope="col" rowSpan={2} className={`${FIRST} align-bottom`}><span className={`flex items-center ${HEAD}`}><bdi>{row.label}</bdi></span></th>
        <th scope="colgroup" colSpan={pivot.cols.length} className="h-7 px-2.5 text-start font-medium"><bdi>{column.label}</bdi></th>
        {totals.rows && <th scope="col" rowSpan={2} className={`${LAST} align-bottom`}><span className={`flex items-center justify-center ${HEAD}`}>{t('pivot.total')}</span></th>}
      </tr>
      <tr>
        {pivot.cols.map((name, i) => (
          <th key={name} scope="col" className={`${HEAD} px-2.5 text-center font-medium last:pe-(--cell-x,10px)`}>
            <Name marks={marks} index={i} shown={column.names[i]} className="mx-auto max-w-40 text-center" />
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
        {pivot.cols.map((col, i) => <td className="px-2.5 text-center font-figure last:pe-(--cell-x,10px)" key={col}><Value cell={pivot.sums[i]} scale={scale} /></td>)}
        {totals.rows && <td className={`${LAST} font-figure`}><Value cell={pivot.grand} scale={scale} /></td>}
      </tr>
    </tfoot>
  );
}

function Spacer({ cols, height }: { cols: number; height: number }) {
  return height > 0 ? <tr aria-hidden="true"><td colSpan={cols} className="p-0" style={{ height }} /></tr> : null;
}

/** Two names across each other: the higher a pair's figure, the more of the brand's colour its cell takes. */
export function PivotGrid(props: Props) {
  const { pivot, row, title, totals } = props;
  const marks = useAxisMarks(pivot.rows, row.column, 'all');
  const scale = useMemo(() => matrixScale(pivot.cells), [pivot]);
  const [view, setView] = useState({ offset: 0, height: 440, rowHeight: 44 });
  const virtual = pivot.rows.length > 100;
  const limit = Math.max(0, pivot.rows.length * view.rowHeight - view.height);
  const offset = virtual ? Math.min(view.offset, limit) : 0;
  const range = rowWindow({ ...view, offset }, pivot.rows.length, virtual ? 8 : 100);
  const cols = pivot.cols.length + 1 + Number(totals.rows);
  return (
    <div
      role="region"
      aria-label={`${title} · ${row.label} × ${props.column.label}`}
      tabIndex={0}
      // What the header and the totals leave is the rows' to share.
      style={{ '--rows': pivot.rows.length, '--edges': totals.cols ? '118px' : '73px' } as CSSProperties}
      className="-mx-(--cell-x,0px) max-h-96 min-h-0 flex-1 overflow-auto focus-visible:-outline-offset-2 in-[.answer-stage]:max-h-none in-[.answer-stage]:[container-type:size]"
      onScroll={(event) => {
        if (!virtual) return;
        const el = event.currentTarget;
        const height = el.querySelector('tbody tr[aria-rowindex]')?.getBoundingClientRect().height || 44;
        setView({ offset: Math.max(0, el.scrollTop - (el.querySelector('thead')?.offsetHeight ?? 0)), height: el.clientHeight, rowHeight: height });
      }}
    >
      <table className="min-w-full border-separate border-spacing-0 whitespace-nowrap text-control" aria-rowcount={2 + pivot.rows.length + Number(totals.cols)}>
        <Header {...props} />
        <tbody>
          <Spacer cols={cols} height={range.before} />
          {pivot.rows.slice(range.first, range.last).map((label, i) => {
            const at = range.first + i;
            return (
              <tr key={label} aria-rowindex={at + 3}>
                <th scope="row" className={`${FIRST} ${STAGE_TEXT}`}>
                  <Name marks={marks} index={at} shown={row.names[at]} className="max-w-72 max-phone:max-w-36" />
                </th>
                {pivot.cols.map((col, j) => <Tinted key={col} cell={pivot.cells[at]?.[j] ?? null} scale={scale} />)}
                {totals.rows && <td className={`${LAST} font-figure text-figure ${STAGE_TEXT}`}><Value cell={pivot.totals[at]} scale={scale} /></td>}
              </tr>
            );
          })}
          <Spacer cols={cols} height={range.after} />
        </tbody>
        <Footer {...props} scale={scale} />
      </table>
    </div>
  );
}
