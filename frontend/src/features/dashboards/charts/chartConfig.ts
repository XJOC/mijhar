import type { ChartConfiguration, ChartDataset, Plugin } from 'chart.js';

import type { ChartData, PlotType, Series } from './chartData';
import { formatAxisValue, NUMBER_LOCALE } from './format';
import { isQuietSeries, plotColors, type Palette } from './palette';
import { htmlTooltip, type OnTip } from './tooltip';

/** Colors and fonts read from tokens.css by the component, so this module stays free of the DOM. */
export interface ChartTheme extends Palette {
  /** The cell fill: pie slice borders and the ring around a hovered point. */
  panel: string;
  /** Axis labels: the muted text colour. */
  text: string;
  grid: string;
  /** The x axis line and the crosshair: the strong seam. */
  baseline: string;
  font: string;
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

function axisConfig(data: ChartData, type: PlotType, theme: ChartTheme, onTip: OnTip): ChartConfiguration<AxisType> {
  const font = { family: theme.font, size: theme.fontSize };
  const colors = plotColors(theme, data, type);
  const xTicks = type === 'bar' ? {} : { maxRotation: 0, autoSkipPadding: LINE_LABEL_GAP };
  const datasets = data.series.map((series, index): ChartDataset<AxisType> => {
    const color = colors[index] ?? theme.accent;
    return type === 'bar' ? barDataset(series, color) : lineDataset(series, color, !isQuietSeries(data, index), type, theme);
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
      plugins: { legend: { display: false }, tooltip: htmlTooltip(onTip, false) },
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

function pieConfig(data: ChartData, theme: ChartTheme, dir: Direction, onTip: OnTip): ChartConfiguration<'pie'> {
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
          backgroundColor: plotColors(theme, data, 'pie'),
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
        tooltip: htmlTooltip(onTip, true),
      },
    },
  };
}

export type PlotConfig = ChartConfiguration<AxisType> | ChartConfiguration<'pie'>;

/**
 * The full Chart.js configuration for data already checked by `toChartData`.
 * The tooltip is drawn by the card from what `onTip` receives.
 */
export function chartConfig(data: ChartData, type: PlotType, theme: ChartTheme, dir: Direction, onTip: OnTip): PlotConfig {
  return type === 'pie' ? pieConfig(data, theme, dir, onTip) : axisConfig(data, type, theme, onTip);
}
