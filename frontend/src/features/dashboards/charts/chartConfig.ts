import type { ChartConfiguration, ChartDataset, Plugin, Scale } from 'chart.js';

import { isTime } from './barLayout';
import { drillOptions, type ChartDrill } from './chartDrill';
import type { ChartData, PlotType, Series } from './chartData';
import { plotFoot, type Foot } from './foot';
import { formatAxisValue, NUMBER_LOCALE } from './format';
import { isQuietSeries, plotColors, type Palette } from './palette';
import { pieConfig } from './pieConfig';
import { COLUMN_SHARE, plotWords, THICKEST_COLUMN, WORD_LINE, type PlotFace, type PlotWords } from './plotFace';
import { aimAt, goalLine, goalRoom } from './goalLine';
import { crosshair, DIMMED_ALPHA, dimOthers, litPoint } from './plotMarks';
import { columnWords, footWords, pointWords, standOn, writeOn } from './plotWords';
import { piled, shareLabel } from './stack';
import { htmlTooltip, type OnTip } from './tooltip';

/** Colors and fonts, which the component reads from tokens.css. */
export interface ChartTheme extends Palette {
  /** The cell fill: pie slice borders and the ring around a hovered point. */
  panel: string;
  /** Axis labels: the muted text colour. */
  text: string;
  /** The values written on the marks, and their colour on a mark in the accent. */
  ink: string;
  onAccent: string;
  /** The marks beside the one that leads. */
  pale: string;
  grid: string;
  /** The x axis line and the crosshair: the strong seam. */
  baseline: string;
  font: string;
  /** The label-small size in pixels, with the face's optical factor applied. */
  fontSize: number;
  dir: Direction;
}

/** The direction of the page's text. Plots always run left to right; only their text follows this. */
export type Direction = 'rtl' | 'ltr';

export type AxisType = 'line' | 'bar';

// Fills under a line, as the alpha of #rrggbbaa: 20% where several share the plot, 16% for the body a lone line stands on.
const AREA_ALPHA = '33';
const BODY_ALPHA = '29';

/** What a chart draws besides its plot in a card of a given height. */
export interface ChartRoom {
  /** The series names above the plot, or below a pie. */
  legend: boolean;
  /** The most labels on the value axis. */
  valueLabels: number;
}

/**
 * Chart.js's default of 11 puts a label on every gridline of a narrow range
 * (148 to 158 thousand); six still lands on round steps, near enough to read
 * any point against. A card one row tall (`rows`, its height in board rows) has
 * room for the plot and its x labels only, so it drops the legend and keeps
 * three (DESIGN.md, Chart axes).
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
 * A word for Chart.js to draw on an axis, in its own direction. The plot runs left to right, which would put the
 * ellipsis of a cut Arabic name before it, and an Arabic unit on the wrong side of its figure.
 */
export function axisWord(text: string): string {
  // A sign stands at the left of its figure whatever the word's direction.
  return `\u2068${text.replace(/^\u2212[\d.,]+/, (figure) => `\u2066${figure}\u2069`)}\u2069`;
}

/** The labels of a value axis. Chart.js passes every tick, so all of them share the unit of the largest. */
export function valueLabel(value: number | string, _index: number, ticks: readonly { value: number }[]): string {
  return axisWord(formatAxisValue(Number(value), ticks.map((tick) => tick.value)));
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
      return axisWord(isTime(label) ? (data.shown[index] ?? label) : label);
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

/** How heavy a line is, and what stands under it. */
interface LineLook {
  width: number;
  fill: string | null;
}

/** Alone, a line stands on a pale body when it starts from zero, and an area is a solid one; beside others both stay light. */
function lineLook(color: string, type: PlotType, alone: boolean, face: PlotFace): LineLook {
  if (type === 'area') {
    return alone ? { width: 0, fill: color } : { width: 2.5, fill: withAlpha(color, AREA_ALPHA) };
  }
  return { width: alone ? 3 : 2.5, fill: alone && face === 'body' ? withAlpha(color, BODY_ALPHA) : null };
}

export function lineDataset(series: Series, color: string, theme: ChartTheme, { width, fill }: LineLook): ChartDataset<'line'> {
  return {
    type: 'line',
    label: series.name,
    data: series.values,
    borderColor: color,
    borderWidth: width,
    borderJoinStyle: 'round',
    borderCapStyle: 'round',
    backgroundColor: fill ?? color,
    fill: fill === null ? false : 'origin',
    pointRadius: 0,
    pointHoverRadius: 5,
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

/** The leading column in the series' colour, as the one under the pointer, and the rest pale; wide enough to be written on. */
function writtenColumns(series: Series, color: string, theme: ChartTheme, words: PlotWords): ChartDataset<'bar'> {
  const colors = series.values.map((_, index) => (index === words.leading ? color : theme.pale));
  return {
    ...barDataset(series, color),
    backgroundColor: colors,
    hoverBackgroundColor: color,
    maxBarThickness: THICKEST_COLUMN,
    categoryPercentage: COLUMN_SHARE,
    barPercentage: 1,
  };
}

function datasetsFor(data: ChartData, type: PlotType, theme: ChartTheme, face: PlotFace, words: PlotWords | null): ChartDataset<AxisType>[] {
  const colors = plotColors(theme, data, type);
  return data.series.map((series, index): ChartDataset<AxisType> => {
    const color = colors[index] ?? theme.accent;
    if (data.stack !== undefined) {
      const flat = type === 'bar' ? barDataset(series, color) : lineDataset(series, color, theme, { width: 0, fill: color });
      return piled(flat, data.series, index, data.stack, theme.panel);
    }
    if (words !== null && type === 'bar' && face !== 'axes') {
      return writeOn(writtenColumns(series, color, theme, words), words);
    }
    if (type === 'bar') {
      return barDataset(series, color);
    }
    const look = isQuietSeries(data, index) ? { width: 1.5, fill: null } : lineLook(color, type, words !== null, face);
    const line = lineDataset(series, color, theme, look);
    return words === null ? line : writeOn(line, words);
  });
}

/**
 * The names at the foot of a plot over time, and of a lone line. An axis would thin them from the first and leave the last
 * period out. Null for names of things, which the axis cuts to their slots, and for columns that carry their own.
 */
export function footOf(data: ChartData, lone: boolean): Foot | null {
  return lone || data.labels.every(isTime) ? plotFoot(data.labels, data.shown) : null;
}

/** What the words of a plot take around it: the values over flat columns, and above a line the values of its points. */
function wordRoom(type: PlotType, face: PlotFace, words: PlotWords | null, foot: Foot | null) {
  const bottom = face === 'flat-under' || foot !== null ? WORD_LINE : 0;
  if (words === null || type === 'bar') {
    return { top: face === 'flat' || face === 'flat-under' ? WORD_LINE : 0, bottom };
  }
  return { top: WORD_LINE + 4, bottom };
}

/** Where the value axis ends: at the highest mark of a plot that says its values, at the whole of shares, and never below the goal. */
function highestMark(data: ChartData, face: PlotFace) {
  if (data.stack === 'percent') {
    return { max: 1 };
  }
  const goal = data.goal ?? 0;
  return face === 'axes' ? { suggestedMax: goal } : { max: Math.max(goal, ...data.series.flatMap((series) => series.values.map((value) => value ?? 0))) };
}

function axisConfig(data: ChartData, type: PlotType, theme: ChartTheme, onTip: OnTip, room: ChartRoom, face: PlotFace, drill?: ChartDrill): ChartConfiguration<AxisType> {
  const font = { family: theme.font, size: theme.fontSize };
  const words = plotWords(data, drill?.lit ?? null);
  const written = face !== 'axes' && face !== 'body';
  const foot = type === 'bar' && written ? null : footOf(data, type !== 'bar' && words !== null);
  const plot = { labels: data.labels, datasets: datasetsFor(data, type, theme, face, words) };
  return {
    type: type === 'bar' ? 'bar' : 'line',
    data: aimAt(foot === null ? plot : standOn(plot, foot), data.goal),
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: NUMBER_LOCALE,
      // Chart.js keeps half a line's width free around the plot, which would frame a body that runs to the card's edges.
      layout: { autoPadding: !written, padding: goalRoom(wordRoom(type, face, words, foot), data.goal) },
      // The tooltip picks the point under the pointer's x, so a thin line is easy to read.
      interaction: { mode: 'index', intersect: false },
      ...drillOptions(drill, false),
      // The legend is drawn above the plot by the card, in the page's own text.
      plugins: { legend: { display: false }, tooltip: htmlTooltip(onTip, false) },
      scales: {
        x: { display: !written, ticks: { ...xTicks(theme, data), display: foot === null }, grid: { display: false }, border: { color: theme.baseline } },
        // Bars and filled bodies are read against zero; a line in its own range by its shape.
        y: {
          display: !written,
          position: 'left',
          beginAtZero: face !== 'axes' || type !== 'line',
          // The highest mark reaches the top: nothing above it needs an axis step.
          ...highestMark(data, face),
          ticks: {
            color: theme.text,
            font,
            maxTicksLimit: room.valueLabels,
            // The highest mark says its own value; the axis keeps to round steps.
            includeBounds: false,
            callback: data.stack === 'percent' ? shareLabel : valueLabel,
          },
          // A solid area would hide the lines its values are read by.
          grid: { color: theme.grid, z: type === 'area' && (words !== null || data.stack !== undefined) ? 1 : 0 },
          border: { display: false },
        },
      },
    },
    plugins: [goalLine(theme), ...axisPlugins(type, theme, face, drill)],
  };
}

/** Bars dim beside a hovered or lit one when they can be clicked; lines keep their crosshair and the lit dot. Words come last. */
function axisPlugins(type: PlotType, theme: ChartTheme, face: PlotFace, drill?: ChartDrill): Plugin<AxisType>[] {
  const foot = footWords(theme);
  if (type === 'bar') {
    const dimmed = drill === undefined ? [] : [dimOthers(withAlpha(theme.panel, DIMMED_ALPHA), face === 'axes' ? drill.lit : null)];
    return [...dimmed, face === 'axes' ? foot : columnWords(theme, face)];
  }
  const lit = drill === undefined ? [] : [litPoint(theme.accent, theme.panel, drill.lit)];
  return [foot, crosshair(theme.baseline), pointWords(theme, face, type === 'area'), ...lit];
}

export type PlotConfig = ChartConfiguration<AxisType> | ChartConfiguration<'pie'>;

/**
 * The full Chart.js configuration for data already checked by `toChartData`,
 * in a card `rows` board rows tall and with the face its pixels allow. The
 * tooltip is drawn by the card from what `onTip` receives.
 */
export function chartConfig(data: ChartData, type: PlotType, theme: ChartTheme, onTip: OnTip, rows: number, drill?: ChartDrill, face: PlotFace = 'axes'): PlotConfig {
  return type === 'pie' ? pieConfig(data, theme, onTip, drill) : axisConfig(data, type, theme, onTip, chartRoom(rows), face, drill);
}
