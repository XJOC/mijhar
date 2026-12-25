import type { ChartDataset, Plugin } from 'chart.js';

import { RIYAL_BOX, RIYAL_PATHS } from '../../../components/riyalShape';
import type { AxisType, ChartTheme } from './chartConfig';
import { WORD_GAP, WORD_LINE, wordFont, type PlotFace, type PlotWords } from './plotFace';

// Chart.js swaps a chart's data in place and keeps its plugins, so what they write travels with the dataset.
const written = new WeakMap<object, PlotWords>();

export function writeOn<T extends ChartDataset<AxisType>>(dataset: T, words: PlotWords): T {
  written.set(dataset, words);
  return dataset;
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
    afterDatasetDraw(chart, { meta, index: at }) {
      const words = written.get(chart.data.datasets[at] ?? {});
      if (words === undefined || meta.type !== 'bar') {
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
        ctx.fillStyle = theme.ink;
        const width = amount(ctx, theme, words, index, null);
        amount(ctx, theme, words, index, { x: x - width / 2, y: Math.min(y, base) - WORD_GAP });
      });
      ctx.restore();
    },
  };
}

// Kept free between a word and the plot's side edge, which on a board is the card's own, and between two names.
const EDGE = 14;
const NAMES_APART = 16;

export interface FootPlace {
  index: number;
  /** The name's left edge, in pixels. */
  left: number;
}

/**
 * Where a body's periods are named: every point an equal step from the first, then the last, the two ends held against
 * the plot's ends. The step is the smallest that keeps the names clear, and a stepped name that would touch the last one
 * gives way to it. `xs` are the points and `widths` their names, in pixels.
 */
export function footPlaces(xs: readonly number[], widths: readonly number[], from: number, to: number): FootPlace[] {
  const count = xs.length;
  const place = (index: number): FootPlace => {
    const width = widths[index] ?? 0;
    const centred = (xs[index] ?? 0) - width / 2;
    return { index, left: index === 0 ? from + EDGE : index === count - 1 ? to - EDGE - width : centred };
  };
  if (count === 0) {
    return [];
  }
  const last = place(count - 1);
  const clear = (before: FootPlace, after: FootPlace) => before.left + (widths[before.index] ?? 0) + NAMES_APART <= after.left;
  for (let step = 1; step < count; step += 1) {
    const stepped = Array.from({ length: Math.ceil((count - 1) / step) }, (_, at) => place(at * step));
    const kept = stepped.filter((one) => one.index === 0 || clear(one, last));
    const places = [...kept, last];
    if (places.slice(1).every((one, at) => clear(places[at] ?? one, one))) {
      return places;
    }
  }
  return [last];
}

/** The periods named at the foot of a lone line or area: inside its body, else under the plot. */
export function footNames(theme: ChartTheme, face: PlotFace, color: string): Plugin<AxisType> {
  return {
    id: 'footNames',
    afterDatasetDraw(chart, { meta, index: at }) {
      const words = written.get(chart.data.datasets[at] ?? {});
      if (words === undefined) {
        return;
      }
      const { ctx, chartArea } = chart;
      ctx.save();
      ctx.direction = theme.dir;
      ctx.font = wordFont(theme, false);
      ctx.fillStyle = face === 'body' ? color : theme.text;
      const widths = words.names.map((name) => ctx.measureText(name).width);
      const xs = meta.data.map((point) => point.x);
      // A body's names keep off the card's edge; beside an axis the end names stand flush with the plot's ends.
      const [from, to] = face === 'axes' ? [chartArea.left - EDGE, chartArea.right + EDGE] : [0, chart.width];
      for (const { index, left } of footPlaces(xs, widths, from, to)) {
        footName(ctx, words.names[index] ?? '', left + (widths[index] ?? 0) / 2, chartArea.bottom, face !== 'body');
      }
      ctx.restore();
    },
  };
}

const SYMBOL_HEIGHT = 0.66;
const SYMBOL_GAP = 0.2;

function symbolWidth(size: number): number {
  return (size * SYMBOL_HEIGHT * RIYAL_BOX.width) / RIYAL_BOX.height;
}

function drawSymbol(ctx: CanvasRenderingContext2D, left: number, baseline: number, size: number) {
  const scale = (size * SYMBOL_HEIGHT) / RIYAL_BOX.height;
  ctx.save();
  ctx.translate(left, baseline - size * SYMBOL_HEIGHT);
  ctx.scale(scale, scale);
  for (const path of RIYAL_PATHS) {
    ctx.fill(new Path2D(path));
  }
  ctx.restore();
}

/** An amount from its left edge: the riyal symbol, then the figure. Returns its width; draws nothing when only measuring. */
function amount(ctx: CanvasRenderingContext2D, theme: ChartTheme, words: PlotWords, index: number, at: { x: number; y: number } | null): number {
  ctx.font = wordFont(theme, true);
  const text = words.values[index] ?? '';
  const lead = words.money ? symbolWidth(theme.fontSize) + theme.fontSize * SYMBOL_GAP : 0;
  const width = ctx.measureText(text).width;
  if (at !== null) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (words.money) {
      drawSymbol(ctx, at.x, at.y, theme.fontSize);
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

/** The highest point's period and value above it; returns what they cover. */
function peakWords(ctx: CanvasRenderingContext2D, theme: ChartTheme, words: PlotWords, peak: { x: number; y: number }, chartWidth: number): Box {
  const name = words.names[words.leading] ?? '';
  const figure = amount(ctx, theme, words, words.leading, null);
  ctx.font = wordFont(theme, false);
  const nameWidth = ctx.measureText(name).width;
  const width = nameWidth + 8 + figure;
  const left = held(peak.x, width, chartWidth);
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
export function endPlace(y: number, before: number, width: number, { chartWidth, floor, font, taken }: EndRoomOnPlot): Box & { under: boolean } {
  const left = chartWidth - EDGE - width;
  const above = { left, width, y: y - WORD_GAP - 3, under: false };
  const under = { left, width, y: y + WORD_GAP + font, under: true };
  const [wanted, other] = before < y ? [under, above] : [above, under];
  const free = (at: Box) => at.y <= floor && at.y >= font && (taken === null || !overlap(at, taken, font + 6));
  return free(wanted) || !free(other) ? wanted : other;
}

function endWords(ctx: CanvasRenderingContext2D, theme: ChartTheme, words: PlotWords, at: Box & { under: boolean }, face: PlotFace, solid: boolean) {
  // Under the point of a solid area the value stands in the accent.
  ctx.fillStyle = solid && at.under && face !== 'axes' ? theme.onAccent : theme.ink;
  amount(ctx, theme, words, lastValue(words), { x: at.left, y: at.y });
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
        taken = peakWords(ctx, theme, words, peak, chart.width);
        dot(ctx, peak.x, peak.y, theme);
      }
      if (end !== undefined) {
        // A body with its names inside keeps the value off their line.
        const floor = chartArea.bottom - (face === 'body' ? WORD_GAP + theme.fontSize + 4 : 2);
        const width = amount(ctx, theme, words, last, null);
        const room = { chartWidth: chart.width, floor, font: theme.fontSize, taken };
        endWords(ctx, theme, words, endPlace(end.y, before?.y ?? end.y, width, room), face, solid);
      }
      ctx.restore();
    },
  };
}
