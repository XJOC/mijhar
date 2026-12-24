import type { ChartConfiguration, ChartDataset, Plugin, Scale } from 'chart.js';

import type { ChartData } from './chartData';
import { barDataset, chartRoom, lineDataset, withAlpha, xTicks, type AxisType, type ChartTheme } from './chartConfig';
import { drillOptions, type ChartDrill } from './chartDrill';
import { axisBounds, type Combo } from './combo';
import { formatAxisValue, NUMBER_LOCALE } from './format';
import { plotColors } from './palette';
import { crosshair, DIMMED_ALPHA, dimOthers } from './plotMarks';
import { htmlTooltip, type OnTip } from './tooltip';

// A plot narrower than this shows only its first and last time labels (charts.md, "Bars with a line").
export const NARROW_PLOT = 260;

// Bars are drawn before lines (a higher `order` is drawn first), so a line stays readable over a bar.
const BARS_FIRST = 2;
const LINES_LAST = 1;

// A line over a bar gets this much of the panel colour around its stroke.
const HALO_WIDTH = 6;

/** A panel-coloured stroke under each line, so it reads where it crosses a bar. */
function halo(color: string): Plugin<AxisType> {
  return {
    id: 'halo',
    beforeDatasetDraw(chart, args) {
      if (args.meta.type !== 'line') {
        return;
      }
      const { ctx } = chart;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = HALO_WIDTH;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let pen = false;
      for (const point of args.meta.data) {
        const { x, y, skip } = point.getProps(['x', 'y', 'skip'], true);
        if (skip === true) {
          pen = false;
        } else {
          (pen ? ctx.lineTo : ctx.moveTo).call(ctx, x, y);
          pen = true;
        }
      }
      ctx.stroke();
      ctx.restore();
    },
  };
}

function valueScale(position: 'left' | 'right', values: readonly number[], steps: number, theme: ChartTheme, labels: number) {
  const bounds = axisBounds(values, steps);
  return {
    position,
    beginAtZero: true,
    ...(bounds === null ? {} : { min: 0, max: bounds.max }),
    ticks: {
      color: theme.text,
      font: { family: theme.font, size: theme.fontSize },
      maxTicksLimit: labels,
      ...(bounds === null ? {} : { stepSize: bounds.step }),
      callback: (value: number | string, _index: number, ticks: { value: number }[]) => formatAxisValue(Number(value), ticks.map((tick) => tick.value)),
    },
    grid: { color: theme.grid, drawOnChartArea: position === 'left' },
    border: { display: false },
  } as const;
}

/**
 * The x labels of a plot that is too narrow for them: only the first and the
 * last are written, each anchored to its end of the plot.
 */
function narrowTicks(base: ReturnType<typeof xTicks>) {
  return {
    ...base,
    autoSkip: false,
    align: 'inner' as const,
    callback(this: Scale, value: number | string, index: number, ticks: { value: number }[]): string {
      return index === 0 || index === ticks.length - 1 ? base.callback.call(this, value) : '';
    },
  };
}

function valuesOf(data: ChartData, combo: Combo, kind: 'bar' | 'line' | 'all'): number[] {
  return data.series.flatMap((series, index) => (kind === 'all' || combo.kinds[index] === kind ? series.values.map((value) => value ?? 0) : []));
}

/**
 * The Chart.js configuration for bars with a line, in a card `rows` board rows
 * tall. Both axes have the same number of steps, so the right axis's labels
 * sit on the gridlines of the left one.
 */
export function comboConfig(combo: Combo, theme: ChartTheme, onTip: OnTip, rows: number, narrow: boolean, drill?: ChartDrill): ChartConfiguration<AxisType> {
  const { data, kinds, secondAxis } = combo;
  const colors = plotColors(theme, data, 'bar');
  const steps = rows <= 1 ? 2 : 4;
  const { valueLabels } = chartRoom(rows);
  const datasets = data.series.map((series, index): ChartDataset<AxisType> => {
    const color = colors[index] ?? theme.accent;
    if (kinds[index] === 'bar') {
      return { ...barDataset(series, color), order: BARS_FIRST, hoverBackgroundColor: color, yAxisID: 'y' };
    }
    return { ...lineDataset(series, color, theme, { width: 2.5, fill: null }), order: LINES_LAST, yAxisID: secondAxis ? 'y1' : 'y' };
  });
  const ticks = xTicks(theme, data);
  return {
    type: 'bar',
    data: { labels: data.labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: NUMBER_LOCALE,
      interaction: { mode: 'index', intersect: false },
      ...drillOptions(drill, false),
      plugins: { legend: { display: false }, tooltip: htmlTooltip(onTip, false) },
      scales: {
        x: { ticks: narrow ? narrowTicks(ticks) : ticks, grid: { display: false }, border: { color: theme.baseline } },
        y: valueScale('left', valuesOf(data, combo, secondAxis ? 'bar' : 'all'), steps, theme, valueLabels),
        ...(secondAxis ? { y1: valueScale('right', valuesOf(data, combo, 'line'), steps, theme, valueLabels) } : {}),
      },
    },
    plugins: [halo(theme.panel), dimOthers(withAlpha(theme.panel, DIMMED_ALPHA), drill?.lit ?? null), crosshair(theme.baseline)],
  };
}
