import { useCallback, useMemo, useState, type ReactNode } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { RiyalSymbol } from '../../../components/Riyal';
import { BarList } from './BarList';
import { drawsBarList } from './barLayout';
import { ChartCanvas } from './ChartCanvas';
import { chartConfig } from './chartConfig';
import { toChartData, type ChartData, type PlotType } from './chartData';
import { ChartLegend } from './ChartLegend';
import { ChartProblemView } from './ChartProblemView';
import { ChartTooltip } from './ChartTooltip';
import { plotColors } from './palette';
import { useChartLook } from './theme';
import { sameTip, type ChartTip } from './tooltip';

interface ResultChartProps {
  result: QueryResult;
  visual: VisualConfig;
  type: PlotType;
  /** The widget title, read by screen readers. */
  label: string;
  /** When the result arrived; a bar list carries it in its footer. */
  stamp?: ReactNode;
}

/** The y axis is in riyals when every value on it is an amount; a pie has no axis. */
function axisInRiyals(data: ChartData, type: PlotType): boolean {
  return type !== 'pie' && data.series.length > 0 && data.series.every((series) => series.money);
}

/**
 * A line, bar, area or pie chart of a query result, or the reason it cannot
 * be drawn. One series of bars over a few categories is a bar list (DESIGN.md,
 * Bar list): a label, a bar and the exact value per row, which a canvas cannot
 * match for reading. Dates and long series stay columns (see barLayout).
 */
export function ResultChart({ result, visual, type, label, stamp }: ResultChartProps) {
  const look = useChartLook();
  const [tip, setTip] = useState<ChartTip | null>(null);
  // Chart.js reports on every pointer move; an unchanged tooltip keeps its render.
  const onTip = useCallback((next: ChartTip | null) => setTip((shown) => (sameTip(shown, next) ? shown : next)), []);
  const built = useMemo(() => {
    const data = toChartData(result, visual, type);
    if (!data.ok) {
      return data;
    }
    return { ok: true as const, data: data.data, config: chartConfig(data.data, type, look.theme, look.dir, onTip) };
  }, [result, visual, type, look, onTip]);

  if (!built.ok) {
    return <ChartProblemView problem={built.problem} />;
  }
  if (drawsBarList(type, visual, result)) {
    return <BarList data={built.data} stamp={stamp} />;
  }
  const { data } = built;
  const pie = type === 'pie';
  const colors = plotColors(look.theme, data, type);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {!pie && (
        <div className="flex items-end justify-between gap-3">
          <ChartLegend names={data.series.map((series) => series.name)} colors={colors} />
          {/* Above the y axis, which sits at the plot's left in either direction. */}
          {axisInRiyals(data, type) && (
            <span className="ms-auto text-label text-muted">
              <RiyalSymbol />
            </span>
          )}
        </div>
      )}
      {/* Chart.js sizes the canvas to its parent, which needs its own height. Keyed by
          theme because its plugins keep the colors they were made with. */}
      <div dir="ltr" className="relative min-h-30 w-full flex-1" onPointerLeave={() => setTip(null)}>
        <ChartCanvas key={look.mode} config={built.config} label={label} />
        {tip !== null && <ChartTooltip tip={tip} data={data} colors={colors} pie={pie} dir={look.dir} />}
      </div>
    </div>
  );
}
