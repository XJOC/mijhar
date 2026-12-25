import { useCallback, useMemo, useState } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { fill } from '../drill';
import { useMarks, type Marks } from '../drillContext';
import { addsUp } from './addsUp';
import { BarList } from './BarList';
import { drawsBarList } from './barLayout';
import { resolveAxes } from './axes';
import { CanvasMarks } from './CanvasMarks';
import { ChartCanvas } from './ChartCanvas';
import type { ChartDrill } from './chartDrill';
import { figureText } from './figure';
import { formatNumber } from './format';
import { chartConfig, chartRoom, pieNames } from './chartConfig';
import { drawnAs, seriesLabel, toChartData, type ChartData, type PlotType, type Series } from './chartData';
import { ChartLegend } from './ChartLegend';
import { ChartProblemView } from './ChartProblemView';
import { ChartTooltip } from './ChartTooltip';
import { UnverifiedPeriod } from './KpiCard';
import { plotColors } from './palette';
import { plotFace, wordWidth } from './plotFace';
import { PieNames } from './PieNames';
import { PieTotal } from './PieTotal';
import { pieShares, pieSum } from './pieSum';
import { useChartLook } from './theme';
import { sameTip, type ChartTip } from './tooltip';
import { useSize } from './useSize';

interface ResultChartProps {
  result: QueryResult;
  visual: VisualConfig;
  type: PlotType;
  /** The widget title, read by screen readers. */
  label: string;
  /** The card's width in board columns: a narrow card has no room for a pie's names beside the ring. */
  cols: number;
  /** The card's height in board rows: one row leaves no room for the legend. */
  rows: number;
}

/** Filter actions must use the original rows even when the pie folded nonadjacent categories. */
function usePlotMarks(result: QueryResult, column: string | null, sliceRows: number[] | undefined) {
  const source = useMemo(() => sliceRows === undefined ? result : {
    ...result, rows: sliceRows.map((index) => result.rows[index] ?? []),
  }, [result, sliceRows]);
  return useMarks(source, column, sliceRows?.length);
}

/** What the plot reads of the marks: which rows filter, which is lit, and the click. */
function chartDrill(marks: Marks, series: Series | undefined): ChartDrill {
  return {
    clickable: (index) => marks.target(index) !== null,
    pick: (index, native, canvas) => marks.pick(index, native, canvas, figureText(series, index)),
    lit: marks.litIndex,
  };
}

/** How many values a split chart draws of all it has, when it cannot add up the rest. */
function leftOut({ split, series }: ChartData): string | null {
  return split === undefined || split.left === 0 ? null : fill(t('chart.split_left'), { shown: formatNumber(series.length), count: formatNumber(series.length + split.left) });
}

interface CanvasPlotProps extends Omit<ResultChartProps, 'result' | 'visual'> {
  data: ChartData;
  marks: Marks;
}

/** What is written beside a pie: its total, when its values make one, and per slice its share and value. */
function pieWords(data: ChartData) {
  return { total: addsUp(data.series[0]?.name ?? '') ? pieSum(data) : null, shares: pieShares(data), figures: data.shown.map((_, index) => figureText(data.series[0], index)) };
}

function CanvasPlot({ data, type, label, cols, rows, marks }: CanvasPlotProps) {
  const look = useChartLook();
  const { ref, size } = useSize<HTMLDivElement>();
  const [tip, setTip] = useState<ChartTip | null>(null);
  // Chart.js reports on every pointer move; an unchanged tooltip keeps its render.
  const onTip = useCallback((next: ChartTip | null) => setTip((shown) => (sameTip(shown, next) ? shown : next)), []);
  const [inspected, setInspected] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [first] = data.series;
  const drill = useMemo(() => (marks.active ? chartDrill(marks, first) : undefined), [marks, first]);
  // Until the box is measured the plot keeps its axes; the measure comes before the first paint.
  const face = useMemo(() => (size === null ? 'axes' : plotFace(data, type, size, wordWidth(look.theme))), [data, type, size, look]);
  const config = useMemo(() => chartConfig(data, type, look.theme, onTip, rows, drill, face), [data, type, look, onTip, rows, drill, face]);
  const colors = useMemo(() => plotColors(look.theme, data, type, marks.litIndex), [look, data, type, marks.litIndex]);
  const pie = useMemo(() => (type === 'pie' ? pieWords(data) : null), [data, type]);
  const { legend } = chartRoom(rows);
  const names = pieNames(cols, rows);
  const reading = pie !== null && names !== 'none' && inspected !== null && inspected < data.shown.length ? inspected : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {pie === null && legend && data.series.length >= 2 && <ChartLegend names={data.series.map(seriesLabel)} colors={colors} squares={type === 'bar' || data.stack !== undefined} note={leftOut(data)} />}
      {/* Chart.js sizes the canvas to its parent, which needs its own height. A card
          one row tall gives it what is left, so nothing is cut. Keyed by the reading of the
          tokens, the type and the face, because its plugins keep what they were made with. A pie's names sit beside that
          parent, never inside it, so the ring stays centred in it, under its total. */}
      <div dir="ltr" className={pie !== null ? `flex min-h-0 flex-1 gap-4 ${names === 'side' ? 'max-phone:flex-col @max-[420px]:flex-col' : 'flex-col'}` : 'contents'}>
        <div ref={ref} className={`flex min-w-0 flex-1 flex-col ${legend ? 'min-h-30' : 'min-h-0'} ${pie !== null ? '' : 'w-full'}`} onPointerLeave={() => setTip(null)}>
          <div className="relative min-h-0 flex-1">
            <ChartCanvas key={`${look.key}-${type}-${face}`} config={config} label={label} activeIndex={pie !== null ? reading ?? active : marks.active ? active : undefined} />
            {marks.active && <CanvasMarks marks={marks} label={label} names={data.shown} figure={(index) => figureText(first, index)} onActive={setActive} />}
            {pie !== null && pie.total !== null && <PieTotal total={pie.total} money={first?.money === true} decimals={first?.decimals ?? null} />}
            {tip !== null && reading === null && <ChartTooltip tip={tip} data={data} colors={colors} pie={pie !== null} shares={pie?.shares ?? []} dir={look.theme.dir} hint={marks.hint(tip.points[0]?.index ?? -1)} />}
          </div>
        </div>
        {pie !== null && names !== 'none' && (
          <PieNames
            names={data.shown} colors={colors} shares={pie.shares} figures={pie.figures}
            place={names} dir={look.theme.dir} marks={marks} other={data.other}
            onInspect={setInspected} current={reading ?? active ?? tip?.points[0]?.index ?? null}
          />
        )}
      </div>
    </div>
  );
}

/**
 * A line, bar, area or pie chart of a query result, or the reason it cannot
 * be drawn. One series of bars over a few categories is a bar list (DESIGN.md,
 * Bar list): a label, a bar and the exact value per row, which a canvas cannot
 * match for reading. Dates and long series stay columns (see barLayout).
 */
export function ResultChart(props: ResultChartProps) {
  if (props.visual.period !== undefined || props.result.period !== undefined) return <UnverifiedPeriod />;
  return <Plot {...props} />;
}

function Plot({ result, visual, type, label, cols, rows }: ResultChartProps) {
  const checked = useMemo(() => toChartData(result, visual, type), [result, visual, type]);
  const marks = usePlotMarks(result, resolveAxes(result, type, visual).x, checked.ok ? checked.data.sliceRows : undefined);
  if (!checked.ok) {
    return <ChartProblemView problem={checked.problem} />;
  }
  if (drawsBarList(type, visual, result)) {
    return <BarList result={result} data={checked.data} marks={marks} />;
  }
  return <CanvasPlot data={checked.data} type={drawnAs(type, checked.data)} label={label} cols={cols} rows={rows} marks={marks} />;
}
