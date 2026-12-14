import { useCallback, useMemo, useState, type ReactNode } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { RiyalSymbol } from '../../../components/Riyal';
import { useMarks, type Marks } from '../drillContext';
import { BarList } from './BarList';
import { drawsBarList } from './barLayout';
import { resolveAxes } from './axes';
import { CanvasMarks } from './CanvasMarks';
import { ChartCanvas } from './ChartCanvas';
import type { ChartDrill } from './chartDrill';
import { figureText } from './figure';
import { chartConfig, chartRoom, pieNames } from './chartConfig';
import { toChartData, type ChartData, type PlotType, type Series } from './chartData';
import { ChartLegend } from './ChartLegend';
import { ChartProblemView } from './ChartProblemView';
import { ChartTooltip } from './ChartTooltip';
import { plotColors } from './palette';
import { PieNames } from './PieNames';
import { PieTotal } from './PieTotal';
import { pieShares, pieSum } from './pieSum';
import { useChartLook } from './theme';
import { sameTip, type ChartTip } from './tooltip';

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
  /** When the result arrived; a bar list carries it in its footer. */
  stamp?: ReactNode;
}

/** Filter actions must use the original rows even when the pie folded nonadjacent categories. */
function usePlotMarks(result: QueryResult, column: string | null, sliceRows: number[] | undefined) {
  const source = useMemo(() => sliceRows === undefined ? result : {
    ...result, rows: sliceRows.map((index) => result.rows[index] ?? []),
  }, [result, sliceRows]);
  return useMarks(source, column, sliceRows?.length);
}

/** The y axis is in riyals when every value on it is an amount; a pie has no axis. */
function axisInRiyals(data: ChartData, type: PlotType): boolean {
  return type !== 'pie' && data.series.length > 0 && data.series.every((series) => series.money);
}

/** What the plot reads of the marks: which rows filter, which is lit, and the click. */
function chartDrill(marks: Marks, series: Series | undefined): ChartDrill {
  return {
    clickable: (index) => marks.target(index) !== null,
    pick: (index, native, canvas) => marks.pick(index, native, canvas, figureText(series, index)),
    lit: marks.litIndex,
  };
}

/**
 * A line, bar, area or pie chart of a query result, or the reason it cannot
 * be drawn. One series of bars over a few categories is a bar list (DESIGN.md,
 * Bar list): a label, a bar and the exact value per row, which a canvas cannot
 * match for reading. Dates and long series stay columns (see barLayout).
 */
export function ResultChart({ result, visual, type, label, cols, rows, stamp }: ResultChartProps) {
  const look = useChartLook();
  const [tip, setTip] = useState<ChartTip | null>(null);
  // Chart.js reports on every pointer move; an unchanged tooltip keeps its render.
  const onTip = useCallback((next: ChartTip | null) => setTip((shown) => (sameTip(shown, next) ? shown : next)), []);
  const [active, setActive] = useState<number | null>(null);
  const checked = useMemo(() => toChartData(result, visual, type), [result, visual, type]);
  const marks = usePlotMarks(result, resolveAxes(result, type, visual).x, checked.ok ? checked.data.sliceRows : undefined);
  const firstSeries = checked.ok ? checked.data.series[0] : undefined;
  const drill = useMemo(() => (marks.active ? chartDrill(marks, firstSeries) : undefined), [marks, firstSeries]);
  const built = useMemo(() => {
    if (!checked.ok) {
      return checked;
    }
    const { data } = checked;
    const total = type === 'pie' ? pieSum(data) : null;
    const shares = type === 'pie' ? pieShares(data) : [];
    return { ok: true as const, data, total, shares, config: chartConfig(data, type, look.theme, onTip, rows, drill) };
  }, [checked, type, look, onTip, rows, drill]);

  if (!built.ok) {
    return <ChartProblemView problem={built.problem} />;
  }
  if (drawsBarList(type, visual, result)) {
    return <BarList result={result} data={built.data} marks={marks} stamp={stamp} />;
  }
  const { data, total, shares } = built;
  const [first] = data.series;
  const pie = type === 'pie';
  const colors = plotColors(look.theme, data, type);
  const { legend } = chartRoom(rows);
  const names = pieNames(cols, rows);
  const riyals = axisInRiyals(data, type);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {!pie && (legend || riyals) && (
        <div className="flex items-end justify-between gap-3">
          {legend && <ChartLegend names={data.series.map((series) => series.name)} colors={colors} />}
          {/* Above the y axis, which sits at the plot's left in either direction. The
              unit stays in a short card: without it the values cannot be read. */}
          {riyals && (
            <span className="ms-auto text-label text-muted">
              <RiyalSymbol />
            </span>
          )}
        </div>
      )}
      {/* Chart.js sizes the canvas to its parent, which needs its own height. A card
          one row tall gives it what is left, so nothing is cut. Keyed by the reading
          of the tokens, because its plugins keep the colors they were made with. A pie's names sit beside that
          parent, never inside it, so the ring stays centred in it, under its total. */}
      <div dir="ltr" className={pie ? `flex min-h-0 flex-1 gap-3 ${names === 'side' ? 'max-phone:flex-col' : 'flex-col'}` : 'contents'}>
        <div className={`relative min-w-0 flex-1 ${legend ? 'min-h-30' : 'min-h-0'} ${pie ? '' : 'w-full'}`} onPointerLeave={() => setTip(null)}>
          <ChartCanvas key={look.key} config={built.config} label={label} activeIndex={marks.active ? active : undefined} />
          {marks.active && <CanvasMarks marks={marks} label={label} names={data.shown} figure={(index) => figureText(first, index)} onActive={setActive} />}
          {pie && total !== null && <PieTotal total={total} money={first?.money === true} decimals={first?.decimals ?? null} />}
          {tip !== null && <ChartTooltip tip={tip} data={data} colors={colors} pie={pie} dir={look.dir} hint={marks.hint(tip.points[0]?.index ?? -1)} />}
        </div>
        {pie && names !== 'none' && <PieNames names={data.shown} colors={colors} shares={shares} place={names} dir={look.dir} marks={marks} figures={data.shown.map((_, index) => figureText(first, index))} />}
      </div>
    </div>
  );
}
