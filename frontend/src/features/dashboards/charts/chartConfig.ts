import type { ChartConfiguration, ChartDataset, Plugin, Scale } from 'chart.js';

import { isTime } from './barLayout';
import { drillOptions, type ChartDrill } from './chartDrill';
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

export type AxisType = 'line' | 'bar';

// Area fill is the series color at 20% opacity, as #rrggbbaa.
const AREA_ALPHA = '33';

/** What a chart draws besides its plot in a card of a given height. */
export interface ChartRoom {
  /** The series names above the plot, or below a pie. */
  legend: boolean;
  /** The most labels on the value axis. */
  valueLabels: number;
}

/**
 * Chart.js's default of 11 puts a label on every gridline of a narrow range
 * (148 to 158 thousand); six still lands on round steps. A card one row tall
 * (`rows`, its height in board rows) has room for the plot and its x labels
 * only, so it drops the legend and keeps three (DESIGN.md, Chart axes).
 */
export function chartRoom(rows: number): ChartRoom {
  return rows <= 1 ? { legend: false, valueLabels: 3 } : { legend: true, valueLabels: 6 };
}

/**
 * Where a pie's slice names go (DESIGN.md, Pie ring), from the card's size in
 * board units. `side` is beside the ring; `below` is under it; `none` hides
 * them (the tooltip still names each slice); `phone` is hidden on the board but
 * shown under the ring on a phone, where every card takes the full width.
 * A card one row tall has no room. One column by two rows keeps the whole card
 * for the ring, so it is never smaller than a pie with no names.
 */
export type PieNames = 'side' | 'below' | 'phone' | 'none';

export function pieNames(cols: number, rows: number): PieNames {
  if (rows <= 1) {
    return 'none';
  }
  if (cols >= 2) {
    return 'side';
  }
  return rows >= 3 ? 'below' : 'phone';
}

// Room between x labels once Chart.js starts skipping them, in pixels.
const LABEL_GAP = 16;

// The narrowest slot a category name is cut to, in pixels: past this, labels
// are skipped instead, so a cut name keeps enough letters to be recognised.
const MIN_SLOT = 96;

const ELLIPSIS = '…';

/** The width of a text in pixels, in the axis font. */
export type Measure = (text: string) => number;

/**
 * The label as it fits in `maxWidth`: whole, or cut at its end with an
 * ellipsis. Cuts fall between characters, never inside a surrogate pair.
 */
export function fitLabel(label: string, maxWidth: number, measure: Measure): string {
  if (measure(label) <= maxWidth) {
    return label;
  }
  const chars = [...label];
  // The longest start that still fits beside the ellipsis.
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(chars.slice(0, mid).join('') + ELLIPSIS) <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return chars.slice(0, low).join('').trimEnd() + ELLIPSIS;
}

/**
 * One x label on a plot `width` pixels wide with `count` labels in all. A
 * category name is cut to its share of the plot, or to `MIN_SLOT` when the
 * share is smaller; dates and times are only skipped, since a cut date reads
 * as another date (DESIGN.md, Chart axes).
 */
export function xLabel(label: string, width: number, count: number, measure: Measure): string {
  if (isTime(label)) {
    return label;
  }
  return fitLabel(label, Math.max(width / Math.max(count, 1), MIN_SLOT) - LABEL_GAP, measure);
}

/**
 * Flat x labels in every axis chart: Chart.js skips the ones that would
 * overlap, evenly, and long category names are cut. The tooltip, drawn by the
 * card from the data, shows them whole.
 */
export function xTicks(theme: ChartTheme, data: ChartData) {
  const count = data.labels.length;
  const font = { family: theme.font, size: theme.fontSize };
  return {
    color: theme.text,
    font,
    maxRotation: 0,
    minRotation: 0,
    autoSkip: true,
    autoSkipPadding: LABEL_GAP,
    // Called once the scale knows its width and before it skips labels.
    callback(this: Scale, value: number | string): string {
      const { ctx } = this;
      ctx.save();
      ctx.font = `${String(font.size)}px ${font.family}`;
      const index = Number(value);
      const label = xLabel(data.labels[index] ?? '', this.width, count, (text) => ctx.measureText(text).width);
      ctx.restore();
      // A date is never cut, so it is drawn as written in Arabic.
      return isTime(label) ? (data.shown[index] ?? label) : label;
    },
  };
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

/** The 1px vertical line under the pointer on line and area charts (DESIGN.md, Line chart). */
export function crosshair(color: string): Plugin<AxisType> {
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

// The mark that is not kept shows through at 55%: the veil is the panel colour at this alpha.
export const DIMMED_ALPHA = '73';

/**
 * Under the pointer, or at the lit mark when the pointer is away, one row of
 * bars stays whole and every other bar is veiled with the panel colour.
 */
export function dimOthers(color: string, lit: number | null): Plugin<AxisType> {
  return {
    id: 'dimOthers',
    afterDatasetDraw(chart, args) {
      const keep = chart.tooltip?.getActiveElements()[0]?.index ?? lit;
      if (keep === null || args.meta.type !== 'bar') {
        return;
      }
      const { ctx } = chart;
      ctx.save();
      ctx.fillStyle = color;
      args.meta.data.forEach((bar, index) => {
        if (index !== keep) {
          const { x, y, base, width } = bar.getProps(['x', 'y', 'base', 'width'], true);
          ctx.beginPath();
          ctx.roundRect(x - width / 2, Math.min(y, base), width, Math.abs(base - y), [3, 3, 0, 0]);
          ctx.fill();
        }
      });
      ctx.restore();
    },
  };
}

/** The point a filter holds, kept as the 9px dot a hovered point shows. */
function litPoint(color: string, ring: string, lit: number | null): Plugin<AxisType> {
  return {
    id: 'litPoint',
    afterDatasetsDraw(chart) {
      const point = lit === null ? undefined : chart.getDatasetMeta(0).data[lit];
      if (point === undefined) {
        return;
      }
      const { ctx } = chart;
      ctx.save();
      ctx.beginPath();
      ctx.arc(point.x, point.y, 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = ring;
      ctx.stroke();
      ctx.restore();
    },
  };
}

export function lineDataset(series: Series, color: string, primary: boolean, type: PlotType, theme: ChartTheme): ChartDataset<'line'> {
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

export function barDataset(series: Series, color: string): ChartDataset<'bar'> {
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

function axisConfig(data: ChartData, type: PlotType, theme: ChartTheme, onTip: OnTip, room: ChartRoom, drill?: ChartDrill): ChartConfiguration<AxisType> {
  const font = { family: theme.font, size: theme.fontSize };
  const colors = plotColors(theme, data, type);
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
      ...drillOptions(drill, false),
      // The legend is drawn above the plot by the card, in the page's own text.
      plugins: { legend: { display: false }, tooltip: htmlTooltip(onTip, false) },
      scales: {
        x: { ticks: xTicks(theme, data), grid: { display: false }, border: { color: theme.baseline } },
        // Bars and filled areas are read against zero; a line is read by its shape.
        y: {
          position: 'left',
          beginAtZero: type !== 'line',
          ticks: {
            color: theme.text,
            font,
            maxTicksLimit: room.valueLabels,
            // Chart.js passes every tick, so all labels share the unit of the largest.
            callback: (value, _index, ticks) => formatAxisValue(Number(value), ticks.map((tick) => tick.value)),
          },
          grid: { color: theme.grid },
          border: { display: false },
        },
      },
    },
    plugins: axisPlugins(type, theme, drill),
  };
}

/** Bars dim beside a hovered or lit one when they can be clicked; lines keep their crosshair and the lit dot. */
function axisPlugins(type: PlotType, theme: ChartTheme, drill?: ChartDrill): Plugin<AxisType>[] {
  if (type === 'bar') {
    return drill === undefined ? [] : [dimOthers(withAlpha(theme.panel, DIMMED_ALPHA), drill.lit)];
  }
  return [crosshair(theme.baseline), ...(drill === undefined ? [] : [litPoint(theme.accent, theme.panel, drill.lit)])];
}

/** The share of the pie's radius left empty, where the total is written. */
export const RING_CUTOUT = 0.62;

/**
 * Tells the HTML total where the ring is. The names sit beside the canvas, not
 * in it, so the ring is centred in the canvas's parent; the variables still come
 * from the layout pass of Chart.js, which knows the ring's size and its border.
 */
const ringMiddle: Plugin<'pie'> = {
  id: 'ringMiddle',
  afterLayout(chart) {
    const { top, bottom, left, right } = chart.chartArea;
    const host = chart.canvas.parentElement;
    if (host === null) {
      return;
    }
    host.style.setProperty('--ring-cy', `${(top + bottom) / 2}px`);
    host.style.setProperty('--ring-d', `${Math.min(right - left, bottom - top) * RING_CUTOUT}px`);
  },
};

// A slice beside the lit one shows through at 55%.
const DIMMED_SLICE = '8c';

function pieConfig(data: ChartData, theme: ChartTheme, onTip: OnTip, drill?: ChartDrill): ChartConfiguration<'pie'> {
  const series = data.series[0];
  const lit = drill?.lit ?? null;
  return {
    type: 'pie',
    data: {
      labels: data.shown,
      datasets: [
        {
          label: series?.name,
          // A pie has no gaps: a NULL slice has no size, and its label stays in the legend.
          data: (series?.values ?? []).map((value) => value ?? 0),
          backgroundColor: plotColors(theme, data, 'pie').map((color, index) => (lit === null || index === lit ? color : withAlpha(color, DIMMED_SLICE))),
          borderColor: theme.panel,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: NUMBER_LOCALE,
      cutout: `${RING_CUTOUT * 100}%`,
      ...drillOptions(drill, true),
      plugins: {
        // The names are drawn by the card as HTML, with each slice's share.
        legend: { display: false },
        tooltip: htmlTooltip(onTip, true),
      },
    },
    plugins: [ringMiddle],
  };
}

export type PlotConfig = ChartConfiguration<AxisType> | ChartConfiguration<'pie'>;

/**
 * The full Chart.js configuration for data already checked by `toChartData`,
 * in a card `rows` board rows tall. The tooltip is drawn by the card from what
 * `onTip` receives.
 */
export function chartConfig(data: ChartData, type: PlotType, theme: ChartTheme, onTip: OnTip, rows: number, drill?: ChartDrill): PlotConfig {
  const room = chartRoom(rows);
  return type === 'pie' ? pieConfig(data, theme, onTip, drill) : axisConfig(data, type, theme, onTip, room, drill);
}
