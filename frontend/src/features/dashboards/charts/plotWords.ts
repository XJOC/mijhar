import type { ChartData as ChartJsData, ChartDataset, Plugin } from 'chart.js';

import { currency, currencySign, RIYAL, SIGN_GAP } from '../../../components/currency';
import { RIYAL_BOX, RIYAL_PATHS } from '../../../components/riyalShape';
import type { AxisType, ChartTheme } from './chartConfig';
import { EDGE, footNames, type Foot } from './foot';
import { WORD_GAP, WORD_LINE, wordFont, type PlotFace, type PlotWords } from './plotFace';

// Chart.js swaps a chart's data in place and keeps its plugins, so what they write travels with the data.
const written = new WeakMap<object, PlotWords>();
const feet = new WeakMap<object, Foot>();

export function writeOn<T extends ChartDataset<AxisType>>(dataset: T, words: PlotWords): T {
  written.set(dataset, words);
  return dataset;
}

/** The data with the names its foot carries, for `footWords`. */
export function standOn(data: ChartJsData<AxisType>, foot: Foot): ChartJsData<AxisType> {
  feet.set(data, foot);
  return data;
}

/** The name at the foot of a column: along it when it is upright, else centred inside it or just below. */
function footName(ctx: CanvasRenderingContext2D, name: string, x: number, base: number, under: boolean) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(name, x, under ? base + WORD_LINE - 8 : base - WORD_GAP);
}

/** A name, then its value, read up from the foot of a column. */
function uprightWords(ctx: CanvasRenderingContext2D, theme: ChartTheme, words: PlotWords, index: number, x: number, foot: number) {
  const start = theme.dir === 'rtl' ? -1 : 1;
  const name = words.names[index] ?? '';
  ctx.save();
  ctx.translate(x, foot - WORD_GAP);
  ctx.rotate((-start * Math.PI) / 2);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'middle';
  ctx.font = wordFont(theme, false);
  ctx.fillText(name, 0, 0);
  const after = start * (ctx.measureText(name).width + WORD_GAP);
  ctx.font = wordFont(theme, true);
  ctx.fillText(words.values[index] ?? '', after, 0);
  ctx.restore();
}

/** Runs `write` in `inside` below `top`, and in `outside` where the words go on past it. */
function paintedAcross(ctx: CanvasRenderingContext2D, { width, top, foot }: { width: number; top: number; foot: number }, inside: string, outside: string, write: () => void) {
  for (const [from, to, color] of [[0, top, outside], [top, foot, inside]] as const) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, from, width, to - from);
    ctx.clip();
    ctx.fillStyle = color;
    write();
    ctx.restore();
  }
}

/** Names and values on the columns themselves. Upright, both read up from the foot; past a short column's top they go on over the panel. */
export function columnWords(theme: ChartTheme, face: PlotFace): Plugin<AxisType> {
  return {
    id: 'columnWords',
    // After every dataset and the goal's line, which the values are read over.
    afterDatasetsDraw(chart) {
      const meta = chart.getDatasetMeta(0);
      const words = written.get(chart.data.datasets[0] ?? {});
      if (words === undefined) {
        return;
      }
      const { ctx, width: across } = chart;
      const pointed = chart.getActiveElements()[0]?.index;
      ctx.save();
      ctx.direction = theme.dir;
      meta.data.forEach((bar, index) => {
        const { x, y, base } = bar.getProps(['x', 'y', 'base']);
        const foot = chart.chartArea.bottom;
        const strong = index === words.leading || index === pointed ? theme.onAccent : theme.ink;
        if (face === 'upright') {
          const box = { width: across, top: Math.min(y, base), foot };
          paintedAcross(ctx, box, strong, theme.ink, () => uprightWords(ctx, theme, words, index, x, foot));
          return;
        }
        ctx.font = wordFont(theme, false);
        ctx.fillStyle = face === 'flat' ? strong : theme.text;
        footName(ctx, words.names[index] ?? '', x, foot, face !== 'flat');
        const width = amount(ctx, theme, words, index, null);
        const at = { x: x - width / 2, y: Math.min(y, base) - WORD_GAP };
        if (width > 0) {
          ctx.fillStyle = theme.panel;
          ctx.fillRect(at.x - 4, at.y - theme.fontSize, width + 8, theme.fontSize + 4);
        }
        ctx.fillStyle = theme.ink;
        amount(ctx, theme, words, index, at);
      });
      ctx.restore();
    },
  };
}

/** The periods under a plot that stands beside an axis. */
export function footWords(theme: ChartTheme): Plugin<AxisType> {
  return {
    id: 'footWords',
    afterDatasetsDraw(chart) {
      const foot = feet.get(chart.data);
      const { ctx, chartArea, scales: { x: axis } } = chart;
      if (foot === undefined || axis === undefined) {
        return;
      }
      ctx.save();
      ctx.direction = theme.dir;
      ctx.font = wordFont(theme, false);
      ctx.fillStyle = theme.text;
      // The end names stand flush with the plot's ends.
      for (const { name, x } of footNames(foot, (at) => axis.getPixelForValue(at), (text) => ctx.measureText(text).width, chartArea.left - EDGE, chartArea.right + EDGE)) {
        footName(ctx, name, x, chartArea.bottom, true);
      }
      ctx.restore();
    },
  };
}

const SYMBOL_HEIGHT = 0.66;

/** The width of the currency's sign, in the font that is set. */
function signWidth(ctx: CanvasRenderingContext2D, size: number): number {
  const code = currency();
  return code !== RIYAL ? ctx.measureText(currencySign(code)).width : (size * SYMBOL_HEIGHT * RIYAL_BOX.width) / RIYAL_BOX.height;
}

function drawSign(ctx: CanvasRenderingContext2D, left: number, baseline: number, size: number) {
  const code = currency();
  if (code !== RIYAL) {
    ctx.save();
    // A right-to-left page would turn "CA$" around.
    ctx.direction = 'ltr';
    ctx.fillText(currencySign(code), left, baseline);
    ctx.restore();
    return;
  }
  const scale = (size * SYMBOL_HEIGHT) / RIYAL_BOX.height;
  ctx.save();
  ctx.translate(left, baseline - size * SYMBOL_HEIGHT);
  ctx.scale(scale, scale);
  for (const path of RIYAL_PATHS) {
    ctx.fill(new Path2D(path));
  }
  ctx.restore();
}

/** An amount from its left edge: the currency's sign, then the figure. Returns its width; draws nothing when only measuring. */
function amount(ctx: CanvasRenderingContext2D, theme: ChartTheme, words: PlotWords, index: number, at: { x: number; y: number } | null): number {
  ctx.font = wordFont(theme, true);
  const text = words.values[index] ?? '';
  const lead = words.money ? signWidth(ctx, theme.fontSize) + theme.fontSize * SIGN_GAP : 0;
  const width = ctx.measureText(text).width;
  if (at !== null) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (words.money) {
      drawSign(ctx, at.x, at.y, theme.fontSize);
    }
    ctx.fillText(text, at.x + lead, at.y);
  }
  return lead + width;
}

/** Where the series ends: its last value that is not NULL. */
function lastValue({ values }: PlotWords): number {
  return values.reduce((last, value, index) => (value === null ? last : index), -1);
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, theme: ChartTheme) {
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, 2 * Math.PI);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.panel;
  ctx.stroke();
}

interface Box {
  left: number;
  /** The baseline. */
  y: number;
  width: number;
}

/** A word's left edge when it is centred on `x` and held inside the plot's sides. */
function held(x: number, width: number, chartWidth: number): number {
  return Math.max(EDGE, Math.min(x - width / 2, chartWidth - width - EDGE));
}

function overlap(a: Box, b: Box, line: number): boolean {
  return Math.abs(a.y - b.y) < line && a.left < b.left + b.width + 8 && b.left < a.left + a.width + 8;
}

/**
 * Which way the words over a point lean from it, so the line does not pass through them: towards the side a slope leaves
 * open, 1 after a fall and -1 before a rise. The highest point has nothing above it, a mark that a filter holds may.
 */
export function leaning(points: readonly { y: number }[], index: number): -1 | 0 | 1 {
  const [before, at, after] = [points[index - 1], points[index], points[index + 1]];
  if (before === undefined || at === undefined || after === undefined) {
    return 0;
  }
  if (before.y < at.y && at.y < after.y) {
    return 1;
  }
  return before.y > at.y && at.y > after.y ? -1 : 0;
}

/** The leading point's period and value above it; returns what they cover. */
function peakWords(ctx: CanvasRenderingContext2D, theme: ChartTheme, words: PlotWords, peak: { x: number; y: number }, lean: number, chartWidth: number): Box {
  const name = words.names[words.leading] ?? '';
  const figure = amount(ctx, theme, words, words.leading, null);
  ctx.font = wordFont(theme, false);
  const nameWidth = ctx.measureText(name).width;
  const width = nameWidth + 8 + figure;
  const left = held(peak.x + lean * (width / 2 + WORD_GAP), width, chartWidth);
  const y = peak.y - WORD_GAP - 3;
  ctx.fillStyle = theme.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(name, theme.dir === 'rtl' ? left + figure + 8 : left, y);
  ctx.fillStyle = theme.ink;
  amount(ctx, theme, words, words.leading, { x: theme.dir === 'rtl' ? left : left + nameWidth + 8, y });
  return { left, y, width };
}

interface EndRoomOnPlot {
  chartWidth: number;
  /** The lowest baseline that stays clear of the names at the foot. */
  floor: number;
  font: number;
  /** What the peak's words cover. */
  taken: Box | null;
}

/**
 * Where the last value stands, against the plot's end: under its point when the line falls to it, above when it rises or
 * runs level, so the line never passes through it. It takes the other side when the peak's words or the foot are there.
 * `y` and `before` are the last point and the one before it, down from the top.
 */
export function endPlace(y: number, before: number, width: number, { chartWidth, floor, font, taken }: EndRoomOnPlot): Box {
  const left = chartWidth - EDGE - width;
  const above = { left, width, y: y - WORD_GAP - 3 };
  const under = { left, width, y: y + WORD_GAP + font };
  const [wanted, other] = before < y ? [under, above] : [above, under];
  const free = (at: Box) => at.y <= floor && at.y >= font && (taken === null || !overlap(at, taken, font + 6));
  return free(wanted) || !free(other) ? wanted : other;
}

/** Whether a word's middle stands on the body under a line: beside a steep fall it does, although it is above the last point. */
export function onBody(points: readonly { x: number; y: number }[], { left, y, width }: Box, font: number): boolean {
  const x = left + width / 2;
  const at = points.findIndex((point) => point.x >= x);
  const [before, after] = [points[at - 1], points[at]];
  if (before === undefined || after === undefined) {
    return false;
  }
  const top = before.y + ((after.y - before.y) * (x - before.x)) / (after.x - before.x);
  return top < y - font / 2;
}

/** The two values a reader looks for: the highest, with its period above its dot, and the last at the plot's end. */
export function pointWords(theme: ChartTheme, face: PlotFace, solid: boolean): Plugin<AxisType> {
  return {
    id: 'pointWords',
    afterDatasetsDraw(chart) {
      const words = written.get(chart.data.datasets[0] ?? {});
      const points = chart.getDatasetMeta(0).data;
      if (words === undefined) {
        return;
      }
      const { ctx, chartArea } = chart;
      const last = lastValue(words);
      const end = points[last];
      const before = points[words.values.slice(0, last).reduce((found, value, index) => (value === null ? found : index), -1)];
      const peak = points[words.leading];
      ctx.save();
      ctx.direction = theme.dir;
      let taken: Box | null = null;
      if (peak !== undefined && words.leading !== last) {
        taken = peakWords(ctx, theme, words, peak, leaning(points, words.leading), chart.width);
        dot(ctx, peak.x, peak.y, theme);
      }
      if (end !== undefined) {
        const floor = chartArea.bottom - 2;
        const width = amount(ctx, theme, words, last, null);
        const at = endPlace(end.y, before?.y ?? end.y, width, { chartWidth: chart.width, floor, font: theme.fontSize, taken });
        ctx.fillStyle = solid && face !== 'axes' && onBody(points, at, theme.fontSize) ? theme.onAccent : theme.ink;
        amount(ctx, theme, words, last, { x: at.left, y: at.y });
      }
      ctx.restore();
    },
  };
}
