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

// Kept free between two names at the foot, in pixels.
const NAME_APART = 30;

/** The points named at the trend's foot: evenly apart, and only where the whole name fits inside. `name` is the widest name, in pixels. */
export function namedPoints(count: number, frame: TrendFrame, name: number): number[] {
  if (!frame.named) {
    return [];
  }
  const room = name + NAME_APART;
  const step = Math.max(1, Math.ceil((count - 1) / Math.max(1, Math.floor(frame.width / room))));
  return Array.from({ length: count }, (_, index) => index).filter((index) => {
    const x = xAt(frame, index, count);
    return (count - 1 - index) % step === 0 && x >= room / 2 && x <= frame.width - room / 2;
  });
}

/** The pointer at `x` marks that point against the one before it, so the first point is never the marked one. */
export function markedPair(x: number, frame: TrendFrame, count: number): number {
  const step = frame.width / Math.max(count - 1, 1);
  return Math.min(Math.max(Math.round(x / step), 1), count - 1);
}

export interface TipPlacement {
  /** After the current point, or before the previous one. */
  side: 'after' | 'before';
  /** Pixels from the plot's left edge for `after`, from its right edge for `before`. */
  offset: number;
  /** At the plot's bottom when the pair sits in its upper half, so the tooltip never covers it. */
  edge: 'top' | 'bottom';
}

const FLIP_AT = 0.55;
const TIP_GAP = 14;
// The tooltip's own width (min-w-42 in TrendLine): a side needs this much room.
const TIP_WIDTH = 168;

/**
 * Where the tooltip sits: after the current point, or before the previous one
 * past 55% of the width, never over the pair. A side without room for the
 * tooltip gives way to the other; when neither has it, it stays inside the plot.
 */
export function tipPlacement(pair: { x: number; previousX: number; high: boolean }, frame: TrendFrame): TipPlacement {
  const edge = pair.high ? 'bottom' : 'top';
  const after: TipPlacement = { side: 'after', offset: pair.x + TIP_GAP, edge };
  const before: TipPlacement = { side: 'before', offset: frame.width - pair.previousX + TIP_GAP, edge };
  const fits = (placement: TipPlacement) => placement.offset + TIP_WIDTH <= frame.width;
  const [preferred, other] = pair.x / frame.width > FLIP_AT ? [before, after] : [after, before];
  const chosen = fits(preferred) || !fits(other) ? preferred : other;
  return { ...chosen, offset: Math.max(0, Math.min(chosen.offset, frame.width - TIP_WIDTH)) };
}
