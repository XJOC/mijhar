import type { CSSProperties, ReactNode } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import { useMarks, type Marks } from '../drillContext';
import { resolveAxes } from './axes';
import { barStyle } from './BarList';
import { ChartLegend } from './ChartLegend';
import { ChartProblemView } from './ChartProblemView';
import type { ChartData, Series } from './chartData';
import { figureText } from './figure';
import { formatNumber } from './format';
import { computeHBar, type HBar } from './hbar';
import { Value } from './kpiParts';
import { CSS_PALETTE, plotColors } from './palette';
import { hbarText } from './readerText';
import { useFittingRows } from './useFit';
import { useSize } from './useSize';

interface HBarChartProps {
  result: QueryResult;
  visual: VisualConfig;
  /** The card's title, for the sentence screen readers get. */
  title: string;
  /** The card's height in board rows: one row drops the footer, two or more bring the legend. */
  rows: number;
  /** When the result arrived, at the footer's end beside the total. */
  stamp?: ReactNode;
}

function BarValue({ series, index, className }: { series: Series; index: number; className: string }) {
  const value = series.values[index] ?? null;
  return (
    <span dir="ltr" className={`font-mono whitespace-nowrap ${className}`}>
      {value === null ? t('value.null') : <Value value={value} money={series.money} decimals={series.decimals} />}
    </span>
  );
}

interface RowProps {
  data: ChartData;
  index: number;
  largest: number;
  colors: readonly string[];
  comparison: readonly boolean[];
  marks: Marks;
}

/**
 * One row: the label, then the bars of every series under a baseline at the
 * track's start. One series is a 16px bar with its value at its end; several
 * are 8px bars, each with its own value. In a narrow cell the row stacks.
 */
function Row({ data, index, largest, colors, comparison, marks }: RowProps) {
  const multi = data.series.length > 1;
  const label = data.shown[index] ?? '';
  const [first] = data.series;
  return (
    <li
      data-row
      className={`${markRowClass(marks, index)} col-span-2 grid grid-cols-subgrid @max-[292px]:col-span-1 @max-[292px]:flex @max-[292px]:flex-col @max-[292px]:gap-1 @max-[292px]:py-1.25`}
    >
      <MarkButton marks={marks} index={index} name={label} figure={figureText(first, index)} />
      <span className="flex min-w-0 max-w-[40cqi] items-baseline gap-2.5 self-center py-1.25 @max-[292px]:max-w-none @max-[292px]:justify-between @max-[292px]:py-0">
        <span className="truncate" title={label}>
          {label}
        </span>
        {!multi && first !== undefined && <BarValue series={first} index={index} className="hidden text-figure text-ink-2 @max-[292px]:inline" />}
      </span>
      <span className="flex flex-col justify-center gap-0.5 border-s border-seam-strong py-1.25 @max-[292px]:border-s-0 @max-[292px]:py-0">
        {data.series.map((series, k) => (
          <span key={series.name} className="flex min-w-0 items-center gap-2">
            <i
              aria-hidden="true"
              className={`block min-w-px rounded-e-[3px] ${multi ? 'h-2' : 'h-4 @max-[292px]:h-2'} w-(--bar-inline) @max-[292px]:w-(--bar-stacked)`}
              style={{ ...barStyle(series.values[index] ?? null, largest), backgroundColor: colors[k] } as CSSProperties}
            />
            <BarValue
              series={series}
              index={index}
              className={`${multi ? 'text-mono-small' : 'text-figure @max-[292px]:hidden'} ${comparison[k] === true ? 'text-muted' : 'text-ink-2'}`}
            />
          </span>
        ))}
      </span>
    </li>
  );
}

function Footer({ hbar, stamp }: { hbar: HBar; stamp: ReactNode }) {
  const [first] = hbar.data.series;
  return (
    <div className="mt-3.5 flex shrink-0 flex-wrap items-baseline justify-between gap-x-3 border-t border-seam pt-2.5 text-label text-muted">
      <p>
        {t('chart.total')}{' '}
        <span dir="ltr" className="font-mono text-figure">
          <Value value={hbar.total} money={first?.money === true} decimals={first?.decimals ?? null} />
        </span>
      </p>
      {stamp}
    </div>
  );
}

function Body({ hbar, title, rows, stamp, marks }: { hbar: HBar; title: string; rows: number; stamp: ReactNode; marks: Marks }) {
  const { ref, size } = useSize<HTMLDivElement>();
  const { data } = hbar;
  const colors = plotColors(CSS_PALETTE, data, 'bar');
  const { ref: list, rows: fitting } = useFittingRows<HTMLUListElement>(`${String(data.labels.length)}|${String(size?.width)}|${String(size?.height)}`);
  const shown = fitting ?? data.labels.length;
  const dropped = data.labels.length - shown;
  return (
    <div ref={ref} className="flex min-h-0 flex-1 flex-col">
      {rows >= 2 && <ChartLegend names={data.series.map((series) => series.name)} colors={colors} squares />}
      <ul
        ref={list}
        aria-label={hbarText(title, hbar)}
        onKeyDown={(event) => moveMarkFocus(event, 'y')}
        className="grid min-h-0 flex-1 grid-cols-[minmax(56px,max-content)_minmax(0,1fr)] content-start gap-x-2.5 overflow-hidden pt-0.5 text-control @max-[292px]:grid-cols-1"
      >
        {data.labels.slice(0, shown).map((label, index) => (
          <Row key={`${String(index)}-${label}`} data={data} index={index} largest={hbar.largest} colors={colors} comparison={hbar.comparison} marks={marks} />
        ))}
        {dropped > 0 && <li className="col-span-full pt-1.5 text-label-small text-muted">{plural('hbar.more', dropped, formatNumber(dropped))}</li>}
      </ul>
      {rows >= 2 && <Footer hbar={hbar} stamp={stamp} />}
    </div>
  );
}

/** Ranked categories as horizontal bars: label, then bar, then value, in reading order (charts.md, "Horizontal bars"). */
export function HBarChart({ result, visual, title, rows, stamp }: HBarChartProps) {
  const computed = computeHBar(result, visual);
  const marks = useMarks(result, resolveAxes(result, 'hbar', visual).x);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  return <Body hbar={computed.hbar} title={title} rows={rows} stamp={stamp} marks={marks} />;
}
