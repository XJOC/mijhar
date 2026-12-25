import { footNames, plotFoot, type FootName } from './foot';
import type { SeriesPoint } from './kpiSeries';

/** Where the KPI series' line goes in the cell (charts.md, "KPI over a time series"). */
export type KpiLineMode = 'side' | 'below' | 'compact' | 'none';

interface CellBox {
  /** The card's height in board rows. */
  rows: number;
  /** The body's own box in pixels. */
  width: number;
  height: number;
}

// The figure and its comparison take this much of the body's height. What is left, with the cell's own foot that the
// trend runs into, is a band worth drawing from here on.
const FIGURE_BLOCK = 112;
const COMPACT_ROOM = 8;
const SIDE_WIDTH = 400;

export function kpiLineMode({ rows, width, height }: CellBox): KpiLineMode {
  if (rows >= 2) {
    return 'below';
  }
  if (width >= SIDE_WIDTH) {
    return 'side';
  }
  return height - FIGURE_BLOCK >= COMPACT_ROOM ? 'compact' : 'none';
}

export interface TrendFrame {
  width: number;
  height: number;
  /** From 70px tall the periods are named inside the trend, at its foot. */
  named: boolean;
  /** On the answer stage, from 150px tall, the highest point is named above itself. */
  tagged: boolean;
}

const NAMED_FROM = 70;
const TAGGED_FROM = 150;
// Pixels kept above the highest point, for its dot or for the words that name it; and the share of the height the
// lowest point stands at, so the trend always has a body. It has no axis: it shows the shape, and the figures say how much.
const HEADROOM = 7;
const TAG_HEADROOM = 52;
const LOWEST = 0.4;

export function trendFrame(width: number, height: number, stage = false): TrendFrame {
  return { width, height, named: height >= NAMED_FROM, tagged: stage && height >= TAGGED_FROM };
}

export interface TrendPoint {
  x: number;
  y: number;
}

function xAt(frame: TrendFrame, index: number, count: number): number {
  return (index * frame.width) / Math.max(count - 1, 1);
}

/** Points spread evenly from edge to edge (time is by order, not by date); a NULL has none. A flat series runs through the middle. */
export function trendPoints(values: readonly (number | null)[], frame: TrendFrame): (TrendPoint | null)[] {
  const known = values.filter((value) => value !== null);
  const low = Math.min(...known);
  const high = Math.max(...known);
  const top = frame.tagged ? TAG_HEADROOM : HEADROOM;
  const inner = frame.height - top;
  return values.map((value, index) => {
    if (value === null) {
      return null;
    }
    const share = high === low ? 0.5 : (value - low) / (high - low);
    return { x: xAt(frame, index, values.length), y: top + inner * (1 - LOWEST) * (1 - share) };
  });
}

/** The highest point's index, the first of equals; null where a series is flat and none stands out. */
export function peakOf(values: readonly (number | null)[]): number | null {
  const known = values.filter((value) => value !== null);
  const high = Math.max(...known);
  return known.length < 2 || high === Math.min(...known) ? null : values.indexOf(high);
}

function round(value: number): string {
  return String(Number(value.toFixed(1)));
}

/** The line through the points; a NULL lifts the pen, so a gap stays a gap. */
export function trendPath(points: readonly (TrendPoint | null)[]): string {
  let pen = false;
  return points
    .map((point) => {
      if (point === null) {
        pen = false;
        return '';
      }
      const command = pen ? 'L' : 'M';
      pen = true;
      return `${command}${round(point.x)},${round(point.y)}`;
    })
    .join('');
}

/** The same points as a body that stands on the frame's foot, one piece per run between gaps. */
export function trendMass(points: readonly (TrendPoint | null)[], foot: number): string {
  const runs: TrendPoint[][] = [[]];
  for (const point of points) {
    if (point === null) {
      runs.push([]);
    } else {
      runs[runs.length - 1]?.push(point);
    }
  }
  return runs
    .map((run) => {
      const [first] = run;
      const last = run[run.length - 1];
      return first === undefined || last === undefined ? '' : `${trendPath(run)}L${round(last.x)},${round(foot)}L${round(first.x)},${round(foot)}Z`;
    })
    .join('');
}

/** The periods named at the trend's foot; none while it is too low for them. */
export function trendNames(points: readonly SeriesPoint[], frame: TrendFrame, measure: (name: string) => number): FootName[] {
  const foot = plotFoot(points.map(({ label }) => label), points.map(({ shown }) => shown));
  return frame.named ? footNames(foot, (at) => xAt(frame, at, points.length), measure, 0, frame.width) : [];
}

/** The pointer at `x` marks that point against the one before it, so the first point is never the marked one. */
export function markedPair(x: number, frame: TrendFrame, count: number): number {
  const step = frame.width / Math.max(count - 1, 1);
  return Math.min(Math.max(Math.round(x / step), 1), count - 1);
}

interface Pair {
  /** Where the compared points stand across the plot, in pixels. */
  x: number;
  previousX: number;
  /** They sit in the plot's upper half. */
  high: boolean;
}

interface Size {
  width: number;
  height: number;
}

const FLIP_AT = 0.55;
const TIP_GAP = 14;
// Kept free between the tooltip and the ends of what holds it: the plot, or the screen where the plot is too small.
const TIP_EDGE = 8;

/** `at`, moved as little as keeps `length` pixels off both ends of the span. */
function inside(at: number, length: number, from: number, to: number): number {
  return Math.max(from + TIP_EDGE, Math.min(at, to - length - TIP_EDGE));
}

/** At the end of the plot that the pair is not at. A plot too low for the tooltip has it below, so the card's figure stays in sight. */
function tipTop(high: boolean, plot: { top: number; height: number }, tip: Size, screen: Size): number {
  const foot = plot.top + plot.height;
  if (tip.height + 2 * TIP_EDGE <= plot.height) {
    return high ? foot - TIP_EDGE - tip.height : plot.top + TIP_EDGE;
  }
  const below = foot + TIP_EDGE;
  return below + tip.height + TIP_EDGE <= screen.height ? below : plot.top - TIP_EDGE - tip.height;
}

/**
 * Where the tooltip sits on the screen: after the current point, or before the
 * previous one past 55% of the plot, never over the pair. A side without room
 * for it gives way to the other; when neither has it, it stays inside.
 */
export function tipPlacement(pair: Pair, plot: Size & { left: number; top: number }, tip: Size, screen: Size): { left: number; top: number } {
  const after = plot.left + pair.x + TIP_GAP;
  const before = plot.left + pair.previousX - TIP_GAP - tip.width;
  const [from, to] = tip.width + 2 * TIP_EDGE <= plot.width ? [plot.left, plot.left + plot.width] : [0, screen.width];
  const fits = (left: number) => inside(left, tip.width, from, to) === left;
  const [preferred, other] = pair.x / plot.width > FLIP_AT ? [before, after] : [after, before];
  return {
    left: inside(fits(preferred) || !fits(other) ? preferred : other, tip.width, from, to),
    top: inside(tipTop(pair.high, plot, tip, screen), tip.height, 0, screen.height),
  };
}
