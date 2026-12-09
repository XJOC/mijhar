import { useEffect, useRef } from 'react';

import type { PlotConfig } from './chartConfig';
import { Chart } from './register';

interface ChartCanvasProps {
  config: PlotConfig;
  /** Read by screen readers in place of the drawing; the widget title. */
  label: string;
  /** A row the keyboard is on: its tooltip and highlight show as under a pointer. Absent leaves the pointer in charge. */
  activeIndex?: number | null;
}

/**
 * The one place that owns a Chart.js instance: created on mount, updated in
 * place when the configuration changes, destroyed on unmount. Pass a memoized
 * configuration, or every render redraws the chart.
 */
export function ChartCanvas({ config, label, activeIndex }: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The type is kept beside the chart because Chart.js types `chart.config` without it.
  const chartRef = useRef<{ chart: Chart; type: PlotConfig['type'] } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    const current = chartRef.current;
    // Chart.js cannot switch an instance between chart types; updating keeps
    // the canvas and animates from the old values to the new.
    if (current !== null && current.type === config.type) {
      current.chart.data = config.data;
      current.chart.options = config.options ?? {};
      current.chart.update();
      return;
    }
    current?.chart.destroy();
    chartRef.current = { chart: new Chart(canvas, config), type: config.type };
  }, [config]);

  // Runs after the configuration's effect, so a rebuilt chart is told again where the keyboard is.
  useEffect(() => {
    const chart = chartRef.current?.chart;
    if (chart === undefined || activeIndex === undefined) {
      return;
    }
    const elements = activeIndex === null ? [] : chart.data.datasets.map((_, datasetIndex) => ({ datasetIndex, index: activeIndex }));
    chart.setActiveElements(elements);
    chart.tooltip?.setActiveElements(elements, { x: 0, y: 0 });
    chart.update('none');
  }, [activeIndex, config]);

  useEffect(
    () => () => {
      chartRef.current?.chart.destroy();
      chartRef.current = null;
    },
    [],
  );

  return <canvas ref={canvasRef} role="img" aria-label={label} />;
}
