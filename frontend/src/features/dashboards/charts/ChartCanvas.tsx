import { useEffect, useRef, useState } from 'react';

import { Button } from '../../../components/Button';
import { t } from '../../../i18n';
import { useSubjectText } from '../../questions/words';
import type { PlotConfig } from './chartConfig';
import type { Chart } from './register';

interface ChartCanvasProps {
  config: PlotConfig;
  /** Read by screen readers in place of the drawing; the widget title. */
  label: string;
  /** The row being inspected via the keyboard or legend. */
  activeIndex?: number | null;
}

type Runtime = typeof import('./register');

// Browsers can remember a rejected module import for the rest of the document.
// Leave the rest of the board usable and let the user choose when to reload.
function PlotLoadFailure() {
  const words = useSubjectText();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 py-4">
      <span className="text-control text-ink-2">{words('widget.render_failed')}</span>
      <Button onClick={() => window.location.reload()}>{t('arrange.reload')}</Button>
    </div>
  );
}

export function ChartCanvas(props: ChartCanvasProps) {
  const [runtime, setRuntime] = useState<Runtime | 'failed' | null>(null);

  useEffect(() => {
    let active = true;
    void import('./register').then(
      (module) => { if (active) setRuntime(module); },
      () => { if (active) setRuntime('failed'); },
    );
    return () => { active = false; };
  }, []);

  if (runtime === 'failed') {
    return <PlotLoadFailure />;
  }
  if (runtime === null) {
    return <div role="img" aria-label={props.label} aria-busy="true" className="h-full w-full animate-pulse bg-skel" />;
  }
  return <Plot {...props} Chart={runtime.Chart} />;
}

/**
 * The one place that owns a Chart.js instance: created on mount, updated in
 * place when the configuration changes, destroyed on unmount. Pass a memoized
 * configuration, or every render redraws the chart.
 */
function Plot({ config, label, activeIndex, Chart }: ChartCanvasProps & Pick<Runtime, 'Chart'>) {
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
  }, [Chart, config]);

  // Runs after the configuration's effect, so a rebuilt chart is told again where the keyboard is.
  useEffect(() => {
    const chart = chartRef.current?.chart;
    if (chart === undefined || activeIndex === undefined) {
      return;
    }
    // A filter may remove the hovered row before the pointer leaves its name.
    const elements = activeIndex === null ? [] : chart.data.datasets.flatMap((set, datasetIndex) =>
      activeIndex < set.data.length ? [{ datasetIndex, index: activeIndex }] : [],
    );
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
