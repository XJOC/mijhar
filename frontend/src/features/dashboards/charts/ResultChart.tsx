import { useMemo } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { BarList } from './BarList';
import { barLayout } from './barLayout';
import { ChartCanvas } from './ChartCanvas';
import { chartConfig } from './chartConfig';
import { toChartData, type PlotType } from './chartData';
import { ChartLegend } from './ChartLegend';
import { ChartProblemView } from './ChartProblemView';
import { useChartLook } from './theme';

interface ResultChartProps {
  result: QueryResult;
  visual: VisualConfig;
  type: PlotType;
  /** The widget title, read by screen readers. */
  label: string;
}

/**
 * A line, bar, area or pie chart of a query result, or the reason it cannot
 * be drawn. One series of bars over a few categories is a bar list (DESIGN.md,
 * Bar list): a label, a bar and the exact value per row, which a canvas cannot
 * match for reading. Dates and long series stay columns (see barLayout).
 */
export function ResultChart({ result, visual, type, label }: ResultChartProps) {
  const look = useChartLook();
  const built = useMemo(() => {
    const data = toChartData(result, visual, type);
    if (!data.ok) {
      return data;
    }
    return { ok: true as const, data: data.data, config: chartConfig(data.data, type, look.theme, look.dir) };
  }, [result, visual, type, look]);

  if (!built.ok) {
    return <ChartProblemView problem={built.problem} />;
  }
  if (type === 'bar' && built.data.series.length === 1 && barLayout(built.data.labels) === 'list') {
    return <BarList data={built.data} />;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {type !== 'pie' && <ChartLegend names={built.data.series.map((series) => series.name)} palette={look.theme} />}
      {/* Chart.js sizes the canvas to its parent, which needs its own height. Keyed by
          theme because its plugins keep the colors they were made with. */}
      <div dir="ltr" className="relative min-h-30 w-full flex-1">
        <ChartCanvas key={look.mode} config={built.config} label={label} />
      </div>
    </div>
  );
}
