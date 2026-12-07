import { useMemo } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { ChartCanvas } from './ChartCanvas';
import { chartConfig } from './chartConfig';
import { toChartData, type PlotType } from './chartData';
import { ChartProblemView } from './ChartProblemView';
import { useChartLook } from './theme';

interface ResultChartProps {
  result: QueryResult;
  visual: VisualConfig;
  type: PlotType;
  /** The widget title, read by screen readers. */
  label: string;
}

/** A line, bar, area or pie chart of a query result, or the reason it cannot be drawn. */
export function ResultChart({ result, visual, type, label }: ResultChartProps) {
  const look = useChartLook();
  const built = useMemo(() => {
    const data = toChartData(result, visual, type);
    if (!data.ok) {
      return data;
    }
    return { ok: true as const, config: chartConfig(data.data, type, look.theme, look.dir) };
  }, [result, visual, type, look]);

  if (!built.ok) {
    return <ChartProblemView problem={built.problem} />;
  }
  // Chart.js sizes the canvas to its parent, which needs its own height.
  return (
    <div className="relative h-64 w-full">
      <ChartCanvas config={built.config} label={label} />
    </div>
  );
}
