import type { ChartDataset, Plugin } from 'chart.js';

import { RIYAL_BOX, RIYAL_PATHS } from '../../../components/riyalShape';
import type { AxisType, ChartTheme } from './chartConfig';
import { WORD_GAP, WORD_LINE, wordFont, type PlotFace, type PlotWords } from './plotFace';
import { namedPoints } from './trend';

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

/** Names and values on the columns themselves. Upright, both read up from the foot; past a short column's top they go on over the panel. */
export function columnWords(theme: ChartTheme, face: PlotFace): Plugin<AxisType> {
  const start = theme.dir === 'rtl' ? -1 : 1;
  return {
    id: 'columnWords',
    afterDatasetDraw(chart, { meta, index: at }) {
      const words = written.get(chart.data.datasets[at] ?? {});
      if (words === undefined || meta.type !== 'bar') {
        return;
      }
      const { ctx } = chart;
      ctx.save();
      ctx.direction = theme.dir;
      meta.data.forEach((bar, index) => {
        const { x, y, base } = bar.getProps(['x', 'y', 'base']);
        const name = words.names[index] ?? '';
        const value = words.values[index] ?? '';
        const foot = chart.chartArea.bottom;
        const strong = index === words.leading ? theme.onAccent : theme.ink;
        if (face === 'upright') {
          ctx.save();
          ctx.translate(x, foot - WORD_GAP);
          ctx.rotate((-start * Math.PI) / 2);
          ctx.textAlign = 'start';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = strong;
          ctx.font = wordFont(theme, false);
          ctx.fillText(name, 0, 0);
          const after = start * (ctx.measureText(name).width + WORD_GAP);
          ctx.font = wordFont(theme, true);
          ctx.fillText(value, after, 0);
          ctx.restore();
          return;
        }
        ctx.font = wordFont(theme, false);
        ctx.fillStyle = face === 'flat' ? strong : theme.text;
        footName(ctx, name, x, foot, face !== 'flat');
        ctx.fillStyle = theme.ink;
        const width = amount(ctx, theme, words, index, null);
        amount(ctx, theme, words, index, { x: x - width / 2, y: Math.min(y, base) - WORD_GAP });
      });
      ctx.restore();
    },
  };
}

/** The periods named at the foot of a line's or an area's body, evenly apart. */
export function footNames(theme: ChartTheme, face: PlotFace, color: string): Plugin<AxisType> {
  return {
    id: 'footNames',
    afterDatasetDraw(chart, { meta, index: at }) {
      const words = written.get(chart.data.datasets[at] ?? {});
      if (words === undefined) {
        return;
      }
      const { ctx, chartArea } = chart;
      const frame = { width: chartArea.width, height: chartArea.height, named: true };
      ctx.save();
      ctx.direction = theme.dir;
      ctx.font = wordFont(theme, false);
      ctx.fillStyle = face === 'body' ? color : theme.text;
      const widest = Math.max(...words.names.map((name) => ctx.measureText(name).width));
      for (const index of namedPoints(words.names.length, frame, widest)) {
        footName(ctx, words.names[index] ?? '', meta.data[index]?.x ?? 0, chartArea.bottom, face !== 'body');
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

/** The room the last value takes after the plot, in pixels: its amount and, when `named`, its period under it. */
export function endRoom(words: PlotWords, measure: (text: string, strong: boolean) => number, theme: ChartTheme, named: boolean): number {
  const last = lastValue(words);
  const figure = measure(words.values[last] ?? '', true) + (words.money ? symbolWidth(theme.fontSize) + theme.fontSize * SYMBOL_GAP : 0);
  return Math.ceil(Math.max(figure, named ? measure(words.names[last] ?? '', false) : 0)) + WORD_GAP + 6;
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

/** The two points a reader looks for: the highest, named above itself, and the last, beside the plot's end. */
export function pointWords(theme: ChartTheme, namedFrom: number): Plugin<AxisType> {
  return {
    id: 'pointWords',
    afterDatasetsDraw(chart) {
      const words = written.get(chart.data.datasets[0] ?? {});
      const points = chart.getDatasetMeta(0).data;
      if (words === undefined) {
        return;
      }
      const { ctx, chartArea } = chart;
      const named = chart.width >= namedFrom;
      const last = lastValue(words);
      const end = points[last];
      const peak = points[words.leading];
      ctx.save();
      ctx.direction = theme.dir;
      if (peak !== undefined && words.leading !== last) {
        const name = words.names[words.leading] ?? '';
        const figure = amount(ctx, theme, words, words.leading, null);
        ctx.font = wordFont(theme, false);
        const nameWidth = ctx.measureText(name).width;
        const total = nameWidth + 8 + figure;
        const left = Math.max(chartArea.left, Math.min(peak.x - total / 2, chart.width - total));
        const y = peak.y - WORD_GAP - 3;
        ctx.fillStyle = theme.text;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(name, theme.dir === 'rtl' ? left + figure + 8 : left, y);
        ctx.fillStyle = theme.ink;
        amount(ctx, theme, words, words.leading, { x: theme.dir === 'rtl' ? left : left + nameWidth + 8, y });
        dot(ctx, peak.x, peak.y, theme);
      }
      if (end !== undefined) {
        const x = end.x + WORD_GAP + 4;
        // Kept inside the plot, both lines of it.
        const y = Math.max(theme.fontSize, Math.min(end.y + theme.fontSize * 0.35, chart.height - (named ? 1.5 * theme.fontSize : 4)));
        ctx.fillStyle = theme.ink;
        amount(ctx, theme, words, last, { x, y });
        if (named) {
          ctx.font = wordFont(theme, false);
          ctx.fillStyle = theme.text;
          ctx.fillText(words.names[last] ?? '', x, y + theme.fontSize * 1.4);
        }
        dot(ctx, end.x, end.y, theme);
      }
      ctx.restore();
    },
  };
}
