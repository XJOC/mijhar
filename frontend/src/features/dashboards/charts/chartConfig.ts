import type { ChartConfiguration, ChartDataset } from 'chart.js';

import type { ChartData, PlotType, Series } from './chartData';
import { NUMBER_LOCALE } from './format';

/** Colors and font read from tokens.css by the component, so this module stays free of the DOM. */
export interface ChartTheme {
  series: string[];
  text: string;
  grid: string;
  surface: string;
  font: string;
}

export type Direction = 'rtl' | 'ltr';

type AxisType = 'line' | 'bar';

// Area fill is the series color at 20% opacity, as #rrggbbaa.
const AREA_ALPHA = '33';

function seriesColor(theme: ChartTheme, index: number): string {
  return theme.series[index % theme.series.length] ?? theme.text;
}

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

function axisDataset(series: Series, index: number, type: PlotType, theme: ChartTheme): ChartDataset<AxisType> {
  const color = seriesColor(theme, index);
  if (type === 'bar') {
    return { type: 'bar', label: series.name, data: series.values, backgroundColor: color };
  }
  return {
    type: 'line',
    label: series.name,
    data: series.values,
    borderColor: color,
    backgroundColor: type === 'area' ? withAlpha(color, AREA_ALPHA) : color,
    fill: type === 'area' ? 'origin' : false,
  };
}

function sharedPlugins(theme: ChartTheme, dir: Direction, showLegend: boolean) {
  const font = { family: theme.font };
  return {
    legend: {
      display: showLegend,
      position: 'bottom' as const,
      rtl: dir === 'rtl',
      textDirection: dir,
      labels: { color: theme.text, font },
    },
    tooltip: { rtl: dir === 'rtl', textDirection: dir, titleFont: font, bodyFont: font },
  };
}

function axisConfig(data: ChartData, type: PlotType, theme: ChartTheme, dir: Direction): ChartConfiguration<AxisType> {
  const ticks = { color: theme.text, font: { family: theme.font } };
  const grid = { color: theme.grid };
  return {
    type: type === 'bar' ? 'bar' : 'line',
    data: {
      labels: data.labels,
      datasets: data.series.map((series, index) => axisDataset(series, index, type, theme)),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: NUMBER_LOCALE,
      plugins: sharedPlugins(theme, dir, data.series.length > 1),
      scales: {
        // The first category sits where reading starts: on the right in rtl.
        x: { reverse: dir === 'rtl', ticks, grid },
        // Bars and filled areas are read against zero; a line is read by its shape.
        y: { position: dir === 'rtl' ? 'right' : 'left', beginAtZero: type !== 'line', ticks, grid },
      },
    },
  };
}

function pieConfig(data: ChartData, theme: ChartTheme, dir: Direction): ChartConfiguration<'pie'> {
  const series = data.series[0];
  return {
    type: 'pie',
    data: {
      labels: data.labels,
      datasets: [
        {
          label: series?.name,
          // A pie has no gaps: a NULL slice has no size, and its label stays in the legend.
          data: (series?.values ?? []).map((value) => value ?? 0),
          backgroundColor: data.labels.map((_, index) => seriesColor(theme, index)),
          borderColor: theme.surface,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: NUMBER_LOCALE,
      plugins: sharedPlugins(theme, dir, true),
    },
  };
}

export type PlotConfig = ChartConfiguration<AxisType> | ChartConfiguration<'pie'>;

/** The full Chart.js configuration for data already checked by `toChartData`. */
export function chartConfig(data: ChartData, type: PlotType, theme: ChartTheme, dir: Direction): PlotConfig {
  return type === 'pie' ? pieConfig(data, theme, dir) : axisConfig(data, type, theme, dir);
}
