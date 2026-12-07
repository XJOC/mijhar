import type { ChartConfiguration, ChartDataset, Plugin } from 'chart.js';

import type { ChartData, PlotType, Series } from './chartData';
import { formatAxisValue, NUMBER_LOCALE } from './format';
import { seriesColors, sliceColors, type Palette } from './palette';

/** Colors and fonts read from tokens.css by the component, so this module stays free of the DOM. */
export interface ChartTheme extends Palette {
  /** Axis labels and the tooltip title: the muted text colour. */
  text: string;
  /** Tooltip values. */
  ink: string;
  grid: string;
  /** The x axis line, the crosshair and the tooltip border: the strong seam. */
  baseline: string;
  /** The tooltip fill: the raised panel. */
  tooltip: string;
  font: string;
  mono: string;
  /** The label-small size in pixels, with the face's optical factor applied. */
  fontSize: number;
}

/** The direction of the page's text. Plots always run left to right; only their text follows this. */
export type Direction = 'rtl' | 'ltr';

type AxisType = 'line' | 'bar';

// Area fill is the series color at 20% opacity, as #rrggbbaa.
const AREA_ALPHA = '33';

// Room between x labels once Chart.js starts skipping them, in pixels.
const LINE_LABEL_GAP = 16;

/**
 * Adds an alpha channel to a #rrggbb or #rgb color (the CSS minifier shortens
 * #aabbcc to #abc); other forms come back unchanged.
 */
export function withAlpha(color: string, alpha: string): string {
  if (/^#[0-9a-f]{3}$/i.test(color)) {
    return `#${[...color.slice(1)].map((digit) => digit + digit).join('')}${alpha}`;
  }
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : color;
}

/** The 1px vertical line under the pointer on line and area charts (DESIGN.md, Line chart). */
function crosshair(color: string): Plugin<AxisType> {
  return {
    id: 'crosshair',
    afterDatasetsDraw(chart) {
      const active = chart.tooltip?.getActiveElements()[0];
      if (active === undefined) {
        return;
      }
      const { ctx, chartArea } = chart;
      const x = Math.round(active.element.x) + 0.5;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, chartArea.top);
      ctx.lineTo(x, chartArea.bottom);
      ctx.stroke();
      ctx.restore();
    },
  };
}

function lineDataset(series: Series, color: string, primary: boolean, type: PlotType, theme: ChartTheme): ChartDataset<'line'> {
  return {
    type: 'line',
    label: series.name,
    data: series.values,
    borderColor: color,
    borderWidth: primary ? 2 : 1.5,
    backgroundColor: type === 'area' ? withAlpha(color, AREA_ALPHA) : color,
    fill: type === 'area' ? 'origin' : false,
    pointRadius: 0,
    pointHoverRadius: 4.5,
    pointHoverBorderWidth: 2,
    pointHoverBackgroundColor: color,
    pointHoverBorderColor: theme.panel,
  };
}

function barDataset(series: Series, color: string): ChartDataset<'bar'> {
  return {
    type: 'bar',
    label: series.name,
    data: series.values,
    backgroundColor: color,
    // Square at the baseline, 3px round at the value end.
    borderRadius: 3,
    borderSkipped: 'start',
    maxBarThickness: 28,
  };
}

function tooltip(theme: ChartTheme, dir: Direction) {
  return {
    rtl: dir === 'rtl',
    textDirection: dir,
    backgroundColor: theme.tooltip,
    borderColor: theme.baseline,
    borderWidth: 1,
    cornerRadius: 6,
    padding: { x: 11, y: 9 },
    caretSize: 0,
    titleColor: theme.text,
    bodyColor: theme.ink,
    titleFont: { family: theme.font, size: theme.fontSize, weight: 'normal' as const },
    bodyFont: { family: theme.mono, size: 13 },
    boxWidth: 10,
    boxHeight: 3,
    boxPadding: 6,
  };
}

function axisConfig(data: ChartData, type: PlotType, theme: ChartTheme, dir: Direction): ChartConfiguration<AxisType> {
  const font = { family: theme.font, size: theme.fontSize };
  const colors = seriesColors(theme, data.series.length);
  const xTicks = type === 'bar' ? {} : { maxRotation: 0, autoSkipPadding: LINE_LABEL_GAP };
  const datasets = data.series.map((series, index): ChartDataset<AxisType> => {
    const color = colors[index] ?? theme.accent;
    return type === 'bar' ? barDataset(series, color) : lineDataset(series, color, index === 0, type, theme);
  });
  return {
    type: type === 'bar' ? 'bar' : 'line',
    data: { labels: data.labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: NUMBER_LOCALE,
      // The tooltip picks the point under the pointer's x, so a thin line is easy to read.
      interaction: { mode: 'index', intersect: false },
      // The legend is drawn above the plot by the card, in the page's own text.
      plugins: { legend: { display: false }, tooltip: tooltip(theme, dir) },
      scales: {
        x: { ticks: { color: theme.text, font, ...xTicks }, grid: { display: false }, border: { color: theme.baseline } },
        // Bars and filled areas are read against zero; a line is read by its shape.
        y: {
          position: 'left',
          beginAtZero: type !== 'line',
          ticks: { color: theme.text, font, callback: (value) => formatAxisValue(Number(value)) },
          grid: { color: theme.grid },
          border: { display: false },
        },
      },
    },
    plugins: type === 'bar' ? [] : [crosshair(theme.baseline)],
  };
}

function pieConfig(data: ChartData, theme: ChartTheme, dir: Direction): ChartConfiguration<'pie'> {
  const series = data.series[0];
  const font = { family: theme.font, size: theme.fontSize };
  return {
    type: 'pie',
    data: {
      labels: data.labels,
      datasets: [
        {
          label: series?.name,
          // A pie has no gaps: a NULL slice has no size, and its label stays in the legend.
          data: (series?.values ?? []).map((value) => value ?? 0),
          backgroundColor: sliceColors(theme, data.labels.length),
          borderColor: theme.panel,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: NUMBER_LOCALE,
      plugins: {
        legend: {
          position: 'bottom',
          rtl: dir === 'rtl',
          textDirection: dir,
          labels: { color: theme.text, font, boxWidth: 10, boxHeight: 10, useBorderRadius: true, borderRadius: 2 },
        },
        tooltip: tooltip(theme, dir),
      },
    },
  };
}

export type PlotConfig = ChartConfiguration<AxisType> | ChartConfiguration<'pie'>;

/** The full Chart.js configuration for data already checked by `toChartData`. */
export function chartConfig(data: ChartData, type: PlotType, theme: ChartTheme, dir: Direction): PlotConfig {
  return type === 'pie' ? pieConfig(data, theme, dir) : axisConfig(data, type, theme, dir);
}
