import type { CSSProperties } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { plural } from '../../../i18n';
import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import { useMarks, type Marks } from '../drillContext';
import { resolveAxes } from './axes';
import { barStyle, BarValue, ListFoot, longestFigure, QUIET_BAR, ROW_BAR, ROW_LIGHTS, ROWS_LIST, STAGE_FIGURE, STAGE_NAME, useOnStage } from './BarList';
import { seriesLabel } from './chartData';
import { ChartLegend } from './ChartLegend';
import { ChartProblemView } from './ChartProblemView';
import { formatNumber } from './format';
import { barFigure, computeHBar, leadingRow, shortFigure, type HBar } from './hbar';
import { CSS_PALETTE, plotColors } from './palette';
import { hbarText } from './readerText';
import { useFittingRows } from './useFit';
import { useSize } from './useSize';

// More rows than the tallest card holds, or than anyone scrolls through on the
// stage. A long ranking is not drawn whole, at every new size, only to find out
// how few of its rows fit; the table has them all.
const MOST_ROWS = 200;

interface HBarChartProps {
  result: QueryResult;
  visual: VisualConfig;
  /** The card's title, for the sentence screen readers get. */
  title: string;
  /** The card's height in board rows: one row drops the footer, two or more bring the legend. */
  rows: number;
}

interface RowProps {
  hbar: HBar;
  index: number;
  colors: readonly string[];
  marks: Marks;
  /** The longest figure of the list, in characters. */
  figure: number;
  /** The one row of a single series whose bar takes the colour. */
  leading: number;
}

/** A series' figure as the row writes it. */
function rowFigure({ result, data, largest }: HBar, index: number, at = 0): string | null {
  return shortFigure(barFigure(result, data, index, at), data.series[at]?.values[index] ?? null, largest);
}

/**
 * One row: the label, then the bars of every series. One series is a 22px bar
 * with its value at its end, in the series' colour when it leads and pale when
 * it does not; several are 10px bars, each with its own value and colour. In a
 * narrow cell the row stacks.
 */
function Row({ hbar, index, colors, marks, figure, leading }: RowProps) {
  const { result, data, largest, comparison } = hbar;
  const exact = barFigure(result, data, index);
  const multi = data.series.length > 1;
  const label = data.shown[index] ?? '';
  const [first] = data.series;
  return (
    <li
      data-row
      className={`${markRowClass(marks, index)} ${ROW_LIGHTS} col-span-2 grid grid-cols-subgrid @max-[292px]:col-span-1 @max-[292px]:flex @max-[292px]:flex-col @max-[292px]:gap-1 @max-[292px]:py-1.25`}
    >
      <MarkButton marks={marks} index={index} name={label} figure={exact} />
      <span className="flex min-w-0 max-w-[40cqi] items-baseline gap-2.5 self-center py-1.25 in-[.answer-stage]:py-0.5 @max-[292px]:max-w-none @max-[292px]:justify-between @max-[292px]:py-0">
        <span className={`truncate font-medium ${STAGE_NAME}`} title={label}>
          {label}
        </span>
        {!multi && first !== undefined && (
          <span dir="ltr" title={exact ?? undefined} className="hidden font-figure text-figure font-semibold whitespace-nowrap text-ink @max-[292px]:inline">
            <BarValue text={rowFigure(hbar, index)} money={first.money} />
          </span>
        )}
      </span>
      <span className="flex flex-col justify-center gap-0.5 py-2 in-[.answer-stage]:py-0.5 @max-[292px]:py-0">
        {data.series.map((series, k) => (
          <span key={series.name} className="flex min-w-0 items-center gap-2.5">
            <i
              aria-hidden="true"
              className={`block min-w-px shrink-0 rounded-hair font-figure ${multi ? 'h-2.5 text-figure-small in-[.answer-stage]:h-[clamp(22px,62cqb/var(--rows),48px)]' : `${ROW_BAR} text-figure font-semibold @max-[292px]:h-2`} ${STAGE_FIGURE} w-(--bar-inline) @max-[292px]:w-(--bar-stacked) ${multi || index === leading ? '' : QUIET_BAR}`}
              style={{ ...barStyle(series.values[index] ?? null, largest, figure), backgroundColor: multi || index === leading ? colors[k] : undefined }}
            />
            <span
              dir="ltr"
              title={barFigure(result, data, index, k) ?? undefined}
              className={`font-figure whitespace-nowrap ${multi ? 'text-figure-small' : 'text-figure font-semibold @max-[292px]:hidden'} ${STAGE_FIGURE} ${comparison[k] === true ? 'text-muted' : 'text-ink'}`}
            >
              <BarValue text={rowFigure(hbar, index, k)} money={series.money} />
            </span>
          </span>
        ))}
      </span>
    </li>
  );
}

function Body({ hbar, title, rows, marks }: { hbar: HBar; title: string; rows: number; marks: Marks }) {
  const { ref, size } = useSize<HTMLDivElement>();
  const { data } = hbar;
  const colors = plotColors(CSS_PALETTE, data, 'bar');
  const { ref: list, rows: fitting } = useFittingRows<HTMLUListElement>(`${String(data.labels.length)}|${String(size?.width)}|${String(size?.height)}`);
  // A board cell drops the rows it cannot hold; the stage keeps them and scrolls.
  const stage = useOnStage(ref);
  const drawn = Math.min(data.labels.length, MOST_ROWS);
  const shown = stage ? drawn : (fitting ?? drawn);
  const dropped = data.labels.length - shown;
  const figure = Math.max(...data.series.map((series, k) => longestFigure(data.labels.slice(0, shown).map((_, index) => rowFigure(hbar, index, k)), series.money)));
  const leading = leadingRow(data.series[0]?.values ?? [], marks.litIndex);
  const more = dropped > 0 ? plural('hbar.more', dropped, formatNumber(dropped)) : '';
  return (
    <div ref={ref} className="flex min-h-0 flex-1 flex-col">
      {rows >= 2 && data.series.length > 1 && <ChartLegend names={data.series.map(seriesLabel)} colors={colors} squares />}
      <ul
        ref={list}
        aria-label={hbarText(title, hbar)}
        onKeyDown={(event) => moveMarkFocus(event, 'y')}
        // Every series of a row takes a share of the height of its own.
        style={{ '--rows': shown * data.series.length } as CSSProperties}
        className={`${ROWS_LIST} grid min-h-0 auto-rows-[minmax(auto,48px)] grid-cols-[minmax(56px,max-content)_minmax(0,1fr)] gap-x-4 overflow-hidden text-control in-[.answer-stage]:overflow-y-auto @max-[292px]:grid-cols-1`}
      >
        {data.labels.slice(0, shown).map((label, index) => (
          <Row key={`${String(index)}-${label}`} hbar={hbar} index={index} colors={colors} marks={marks} figure={figure} leading={leading} />
        ))}
        {more !== '' && rows < 2 && <li className="col-span-full pt-1.5 text-label-small text-muted">{more}</li>}
      </ul>
      {rows >= 2 && <ListFoot total={hbar.total} money={data.series[0]?.money === true} more={more} />}
    </div>
  );
}

/** Ranked categories as horizontal bars: label, then bar, then value, in reading order (charts.md, "Horizontal bars"). */
export function HBarChart({ result, visual, title, rows }: HBarChartProps) {
  const computed = computeHBar(result, visual);
  const marks = useMarks(result, resolveAxes(result, 'hbar', visual).x);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  return <Body hbar={computed.hbar} title={title} rows={rows} marks={marks} />;
}
