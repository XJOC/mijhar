import { useMemo, useState } from 'react';

import { columnAlign } from '../../../components/DataTable';
import { rowWindow } from '../../../components/DataTableWindow';
import { RiyalSymbol } from '../../../components/Riyal';
import { t } from '../../../i18n';
import { useMarks, type Marks } from '../drillContext';
import { formatCell } from './format';
import type { Pivot } from './pivot';

interface Props {
  pivot: Pivot;
  row: string;
  column: string;
  title: string;
  totals: { rows: boolean; cols: boolean };
  money: boolean;
}

// As in every other table, figures line up by their units and the outer cells stand on the card's own padding.
const CELL = `h-11 whitespace-nowrap border-b border-grid bg-panel px-3.5 last:pe-(--cell-x,14px) ${columnAlign(true).text}`;
const FIRST = 'sticky start-0 z-1 border-b border-grid bg-panel ps-(--cell-x,14px) pe-3.5 text-start font-medium';
const LAST = 'sticky end-0 border-s border-seam font-semibold max-phone:static';

function useAxisMarks(names: string[], axis: string, action: 'all' | 'rows') {
  const source = useMemo(() => ({ columns: [axis], rows: names.map((name) => [name]), truncated: false }), [names, axis]);
  return useMarks(source, axis, undefined, action);
}

function Label({ marks, name, index }: { marks: Marks; name: string; index: number }) {
  if (marks.target(index) === null) return <bdi>{name}</bdi>;
  return (
    <button
      type="button"
      className="h-11 text-accent-text hover:underline aria-pressed:font-semibold"
      aria-pressed={marks.lit(index)}
      title={marks.hint(index) ?? undefined}
      onClick={(event) => marks.pick(index, event.nativeEvent, event.currentTarget, null)}
    >
      <bdi>{name}</bdi>
    </button>
  );
}

function number(value: string | null) {
  return value === null ? <span className="text-muted" aria-label={t('pivot.none')}>—</span> : <bdi dir="ltr">{formatCell(value)}</bdi>;
}

function Header({ pivot, row, column, totals, money }: Props) {
  const marks = useAxisMarks(pivot.cols, column, 'rows');
  return (
    <thead className="sticky top-0 z-3 bg-panel text-label text-muted [&_th]:border-seam">
      <tr>
        <th scope="col" rowSpan={2} className={`${FIRST} pb-2.5 align-bottom`}><bdi>{row}</bdi></th>
        {/* The unit belongs to every figure under this name. */}
        <th scope="colgroup" colSpan={pivot.cols.length} className="h-9 px-3.5 text-start font-medium"><bdi>{column}</bdi> {money && <RiyalSymbol />}</th>
        {totals.rows && <th scope="col" rowSpan={2} className={`${CELL} ${LAST} pb-2.5 align-bottom`}>{t('pivot.total')}</th>}
      </tr>
      <tr>
        {/* Beside the totals, which start in the row above, the last name is not the outer cell. */}
        {pivot.cols.map((name, i) => <th key={name} scope="col" className={`${CELL} font-medium ${totals.rows ? 'last:pe-3.5!' : ''}`}><Label marks={marks} index={i} name={name} /></th>)}
      </tr>
    </thead>
  );
}

function Footer({ pivot, totals }: Props) {
  if (!totals.cols) return null;
  return (
    <tfoot className="sticky bottom-0 z-2 bg-panel font-figure text-figure font-semibold">
      <tr aria-rowindex={pivot.rows.length + 3} className="[&>*]:border-t [&>*]:border-b-0 [&>*]:border-t-seam-strong">
        <th scope="row" className={`${FIRST} text-control font-semibold!`}>{t('pivot.total')}</th>
        {pivot.cols.map((col, i) => <td className={CELL} key={col}>{number(pivot.sums[i] ?? null)}</td>)}
        {totals.rows && <td className={`${CELL} ${LAST}`}>{number(pivot.grand)}</td>}
      </tr>
    </tfoot>
  );
}

function Spacer({ cols, height }: { cols: number; height: number }) {
  return height > 0 ? <tr aria-hidden="true"><td colSpan={cols} className="p-0" style={{ height }} /></tr> : null;
}

export function PivotGrid(props: Props) {
  const { pivot, row, title, totals } = props;
  const marks = useAxisMarks(pivot.rows, row, 'all');
  const [view, setView] = useState({ offset: 0, height: 440, rowHeight: 44 });
  const virtual = pivot.rows.length > 100;
  const limit = Math.max(0, pivot.rows.length * view.rowHeight - view.height);
  const offset = virtual ? Math.min(view.offset, limit) : 0;
  const range = rowWindow({ ...view, offset }, pivot.rows.length, virtual ? 8 : 100);
  const cols = pivot.cols.length + 1 + Number(totals.rows);
  return (
    <div
      role="region"
      aria-label={`${title} · ${row} × ${props.column}`}
      tabIndex={0}
      className="-mx-(--cell-x,0px) max-h-96 min-h-0 flex-1 overflow-auto focus-visible:-outline-offset-2 in-[.answer-stage]:max-h-none"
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
              <tr key={label} aria-rowindex={at + 3} className="hover:[&>*]:bg-panel-2">
                <th scope="row" className={FIRST}><Label marks={marks} name={label} index={at} /></th>
                {pivot.cols.map((col, j) => <td key={col} className={`${CELL} font-figure text-figure`}>{number(pivot.cells[at]?.[j] ?? null)}</td>)}
                {totals.rows && <td className={`${CELL} ${LAST} font-figure text-figure`}>{number(pivot.totals[at] ?? null)}</td>}
              </tr>
            );
          })}
          <Spacer cols={cols} height={range.after} />
        </tbody>
        <Footer {...props} />
      </table>
    </div>
  );
}
