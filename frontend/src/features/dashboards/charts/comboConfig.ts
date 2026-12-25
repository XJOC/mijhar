import type { ChartConfiguration, ChartDataset, Plugin, Scale } from 'chart.js';

import type { ChartData, Series } from './chartData';
import { barDataset, chartRoom, footOf, lineDataset, valueLabel, withAlpha, xTicks, type AxisType, type ChartTheme } from './chartConfig';
import { drillOptions, type ChartDrill } from './chartDrill';
import { axisBounds, type Combo } from './combo';
import { NUMBER_LOCALE } from './format';
import { plotColors } from './palette';
import { WORD_LINE } from './plotFace';
import { goalLine } from './goalLine';
import { crosshair, DIMMED_ALPHA, dimOthers } from './plotMarks';
import { footWords, standOn } from './plotWords';
import { piled, pileTotal, shareLabel } from './stack';
import { htmlTooltip, type OnTip } from './tooltip';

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

// Chart.js's tick mark and the padding on both sides of a label.
const LABEL_ROOM = 14;

/** Chart.js gives each of two axes a quarter of the plot at most, which cuts the figures of a narrow card. */
function wholeLabels(scale: Scale, font: string) {
  const { ctx } = scale;
  ctx.save();
  ctx.font = font;
  const widest = Math.max(0, ...scale.ticks.map(({ label }) => ctx.measureText(String(label ?? '')).width));
  ctx.restore();
  scale.width = Math.max(scale.width, Math.ceil(widest) + LABEL_ROOM);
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
      callback: valueLabel,
    },
    afterFit: (scale: Scale) => wholeLabels(scale, `${String(theme.fontSize)}px ${theme.font}`),
    grid: { color: theme.grid, drawOnChartArea: position === 'left' },
    border: { display: false },
  } as const;
}

function valuesOf(data: ChartData, combo: Combo, kind: 'bar' | 'line' | 'all'): number[] {
  return data.series.flatMap((series, index) => (kind === 'all' || combo.kinds[index] === kind ? series.values.map((value) => value ?? 0) : []));
}

/** What the first axis has to hold: its values, the piles they make, and the goal. */
function firstAxis(combo: Combo, bars: readonly Series[]): number[] {
  const { data, secondAxis } = combo;
  const piles = data.stack === 'stacked' ? data.labels.map((_, index) => pileTotal(bars, index) ?? 0) : [];
  return [...valuesOf(data, combo, secondAxis ? 'bar' : 'all'), ...piles, data.goal ?? 0];
}

/** Shares run from nothing to the whole, whatever the values are. */
function shareScale(theme: ChartTheme, labels: number) {
  const scale = valueScale('left', [1], 4, theme, labels);
  return { ...scale, ticks: { ...scale.ticks, callback: shareLabel } };
}

/**
 * The Chart.js configuration for bars with a line, in a card `rows` board rows
 * tall. Both axes have the same number of steps, so the right axis's labels
 * sit on the gridlines of the left one.
 */
export function comboConfig(combo: Combo, theme: ChartTheme, onTip: OnTip, rows: number, drill?: ChartDrill): ChartConfiguration<AxisType> {
  const { data, kinds, secondAxis } = combo;
  const colors = plotColors(theme, data, 'bar');
  const steps = rows <= 1 ? 2 : 4;
  const { valueLabels } = chartRoom(rows);
  const bars = data.series.filter((_, index) => kinds[index] === 'bar');
  const datasets = data.series.map((series, index): ChartDataset<AxisType> => {
    const color = colors[index] ?? theme.accent;
    if (kinds[index] === 'bar') {
      const bar = { ...barDataset(series, color), order: BARS_FIRST, hoverBackgroundColor: color, yAxisID: 'y' };
      return data.stack === undefined || bars.length < 2 ? bar : piled(bar, bars, bars.indexOf(series), data.stack, theme.panel);
    }
    return { ...lineDataset(series, color, theme, { width: 2.5, fill: null }), order: LINES_LAST, yAxisID: secondAxis ? 'y1' : 'y' };
  });
  const foot = footOf(data, false);
  const plot = { labels: data.labels, datasets };
  return {
    type: 'bar',
    data: foot === null ? plot : standOn(plot, foot),
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: NUMBER_LOCALE,
      layout: { padding: { bottom: foot === null ? 0 : WORD_LINE } },
      interaction: { mode: 'index', intersect: false },
      ...drillOptions(drill, false),
      plugins: { legend: { display: false }, tooltip: htmlTooltip(onTip, false) },
      scales: {
        x: { ticks: { ...xTicks(theme, data), display: foot === null }, grid: { display: false }, border: { color: theme.baseline } },
        y: data.stack === 'percent' ? shareScale(theme, valueLabels) : valueScale('left', firstAxis(combo, bars), steps, theme, valueLabels),
        ...(secondAxis ? { y1: valueScale('right', valuesOf(data, combo, 'line'), steps, theme, valueLabels) } : {}),
      },
    },
    plugins: [halo(theme.panel), dimOthers(withAlpha(theme.panel, DIMMED_ALPHA), drill?.lit ?? null), footWords(theme), crosshair(theme.baseline), ...(data.goal === undefined ? [] : [goalLine(theme, data.goal)])],
  };
}
