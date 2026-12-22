import type { CSSProperties, ReactNode } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import { useMarks, type Marks } from '../drillContext';
import { resolveAxes } from './axes';
import { barStyle, BarValue, longestFigure, STAGE_BAR, STAGE_FIGURE, STAGE_LIST, STAGE_NAME, useOnStage } from './BarList';
import { ChartLegend } from './ChartLegend';
import { ChartProblemView } from './ChartProblemView';
import { formatNumber } from './format';
import { barFigure, computeHBar, type HBar } from './hbar';
import { Figure } from './kpiParts';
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

interface RowProps {
  hbar: HBar;
  index: number;
  colors: readonly string[];
  marks: Marks;
  /** The longest figure of the list, in characters. */
  figure: number;
}

/**
 * One row: the label, then the bars of every series under a baseline at the
 * track's start. One series is a 16px bar with its value at its end; several
 * are 8px bars, each with its own value. In a narrow cell the row stacks.
 */
function Row({ hbar, index, colors, marks, figure }: RowProps) {
  const { result, data, largest, comparison } = hbar;
  const text = barFigure(result, data, index);
  const multi = data.series.length > 1;
  const label = data.shown[index] ?? '';
  const [first] = data.series;
  return (
    <li
      data-row
      className={`${markRowClass(marks, index)} col-span-2 grid grid-cols-subgrid @max-[292px]:col-span-1 @max-[292px]:flex @max-[292px]:flex-col @max-[292px]:gap-1 @max-[292px]:py-1.25`}
    >
      <MarkButton marks={marks} index={index} name={label} figure={text} />
      <span className="flex min-w-0 max-w-[40cqi] items-baseline gap-2.5 self-center py-1.25 in-[.answer-stage]:py-0.5 @max-[292px]:max-w-none @max-[292px]:justify-between @max-[292px]:py-0">
        <span className={`truncate ${STAGE_NAME}`} title={label}>
          {label}
        </span>
        {!multi && first !== undefined && (
          <span dir="ltr" className="hidden font-mono text-figure whitespace-nowrap text-ink-2 @max-[292px]:inline">
            <BarValue text={text} money={first.money} />
          </span>
        )}
      </span>
      <span className="flex flex-col justify-center gap-0.5 border-s border-seam-strong py-1.25 in-[.answer-stage]:py-0.5 @max-[292px]:border-s-0 @max-[292px]:py-0">
        {data.series.map((series, k) => (
          <span key={series.name} className="flex min-w-0 items-center gap-2">
            <i
              aria-hidden="true"
              className={`block min-w-px shrink-0 rounded-e-[3px] font-mono ${multi ? 'h-2 text-mono-small' : 'h-4 text-figure @max-[292px]:h-2'} ${STAGE_FIGURE} w-(--bar-inline) @max-[292px]:w-(--bar-stacked) ${STAGE_BAR}`}
              style={{ ...barStyle(series.values[index] ?? null, largest, figure), backgroundColor: colors[k] } as CSSProperties}
            />
            <span
              dir="ltr"
              className={`font-mono whitespace-nowrap ${multi ? 'text-mono-small' : 'text-figure @max-[292px]:hidden'} ${STAGE_FIGURE} ${comparison[k] === true ? 'text-muted' : 'text-ink-2'}`}
            >
              <BarValue text={k === 0 ? text : barFigure(result, data, index, k)} money={series.money} />
            </span>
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
          <Figure cell={hbar.total} money={first?.money === true} />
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
  // A board cell drops the rows it cannot hold; the stage keeps them all and scrolls.
  const stage = useOnStage(ref);
  const shown = stage ? data.labels.length : (fitting ?? data.labels.length);
  const dropped = data.labels.length - shown;
  const figure = Math.max(...data.series.map((series, k) => longestFigure(data.labels.map((_, index) => barFigure(hbar.result, data, index, k)), series.money)));
  return (
    <div ref={ref} className="flex min-h-0 flex-1 flex-col">
      {rows >= 2 && <ChartLegend names={data.series.map((series) => series.name)} colors={colors} squares />}
      <ul
        ref={list}
        aria-label={hbarText(title, hbar)}
        onKeyDown={(event) => moveMarkFocus(event, 'y')}
        // Every series of a row takes a share of the height of its own.
        style={{ '--rows': data.labels.length * data.series.length } as CSSProperties}
        className={`${STAGE_LIST} grid min-h-0 flex-1 grid-cols-[minmax(56px,max-content)_minmax(0,1fr)] content-start gap-x-2.5 overflow-hidden pt-0.5 text-control in-[.answer-stage]:overflow-y-auto @max-[292px]:grid-cols-1`}
      >
        {data.labels.slice(0, shown).map((label, index) => (
          <Row key={`${String(index)}-${label}`} hbar={hbar} index={index} colors={colors} marks={marks} figure={figure} />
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
